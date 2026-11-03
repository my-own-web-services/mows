import Map, { type MapView } from "@/components/map/Map";
import type { MowsMapStyle } from "@/lib/mapStyles";
import NumberInput from "@/components/input/numberInput/NumberInput";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type * as MapLibre from "maplibre-gl";
import { loadMapbox } from "@/components/map/mapboxModule";
import baseEnglishTranslation from "@/lib/languages/en-US/default";
import { MapPin, X } from "lucide-react";
import * as React from "react";
import { type CSSProperties, PureComponent, createRef } from "react";
import { MowsContext } from "@/lib/mowsContext/MowsContext";

// Stable per-instance suffix for the latitude / longitude field ids so
// their visible `<label htmlFor>` associations are unique when several
// pickers share a page. Class components can't use `useId`; a module
// counter is deterministic within a client SPA (no SSR hydration here).
let locationPickerInstanceCounter = 0;

// Marker palette — a fixed vivid fill that pops on any map tile, plus a
// halo whose tone flips with the active style. `text-primary` (the
// previous setup) inherited the theme accent, which on a dark theme + a
// dark map style left the marker indistinguishable from the canvas. A
// fixed amber-with-contrasting-outline reads cleanly on light tiles
// (cream / sand / paper styles) AND on dark tiles (satellite, dark
// basemaps) without depending on what the consuming app picks for its
// theme accent.
const MARKER_FILL = `#f59e0b`; // amber-500
const MARKER_HALO_FOR_LIGHT_MAP = `#0a0a0a`; // dark outline against bright tiles
const MARKER_HALO_FOR_DARK_MAP = `#ffffff`; // light outline against dark tiles

const buildMarkerSvg = (mapMode: `dark` | `light` | undefined): string => {
    const halo = mapMode === `dark` ? MARKER_HALO_FOR_DARK_MAP : MARKER_HALO_FOR_LIGHT_MAP;
    // `paint-order="stroke"` paints the halo first so the fill stays a
    // crisp amber teardrop rather than getting blended into the halo at
    // the seam.
    return `<svg viewBox="0 0 24 24" class="h-7 w-7 drop-shadow" aria-hidden="true" data-map-mode="${mapMode ?? `light`}"><path d="M12 2a8 8 0 0 0-8 8c0 5.5 8 12 8 12s8-6.5 8-12a8 8 0 0 0-8-8Zm0 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z" fill="${MARKER_FILL}" stroke="${halo}" stroke-width="1.5" stroke-linejoin="round" paint-order="stroke"/></svg>`;
};

export interface PickedLocation {
    readonly longitude: number;
    readonly latitude: number;
}

export interface LocationPickerProps {
    readonly className?: string;
    readonly style?: CSSProperties;
    /**
     * Override the map style for this picker, forwarded to `<Map>`. Without
     * it the map falls back to `currentMapStyle` on `MowsContext` — a picker
     * rendered OUTSIDE a `<MowsProvider>` MUST pass this, otherwise the map
     * has no style at all and renders its error state.
     */
    readonly mapStyle?: MowsMapStyle;
    /** Controlled value — the currently selected point, or `null` for none. */
    readonly value?: PickedLocation | null;
    /** Uncontrolled seed. Ignored when `value` is set. */
    readonly defaultValue?: PickedLocation | null;
    /** Fired with the new point each time the user clicks the map or clears. */
    readonly onChange?: (next: PickedLocation | null) => void;
    /** Initial camera. Defaults to the world view. */
    readonly initialView?: MapView;
    /** Whether to show a "Clear selection" button when a point is picked. */
    readonly clearable?: boolean;
    /** Fixed height for the embedded map. Defaults to `400px`. */
    readonly height?: number | string;
    /**
     * Optional polyline drawn on the map as `[longitude, latitude]` pairs, e.g.
     * a GPX route. Updates live; pass an empty array (or omit) to clear it.
     */
    readonly track?: ReadonlyArray<readonly [number, number]>;
}

const TRACK_SOURCE_ID = `mows-lp-track`;
const TRACK_CASING_LAYER = `mows-lp-track-casing`;
const TRACK_LINE_LAYER = `mows-lp-track-line`;

interface LocationPickerState {
    readonly internal: PickedLocation | null;
}

/**
 * Form-style location input. Wraps `<Map>` and turns map clicks into a
 * single picked point; renders a themed pin marker at the selection.
 *
 * Controlled (`value` + `onChange`) and uncontrolled (`defaultValue`)
 * usage are both supported. A small readout strip below the map shows
 * the resolved longitude / latitude rounded to 5 decimals (≈ 1 m) so
 * callers can copy the value without inspecting React state.
 */
export default class LocationPicker extends PureComponent<
    LocationPickerProps,
    LocationPickerState
> {
    // `currentMapStyle.mode` is the signal the marker SVG keys off. Reading
    // it via the static contextType keeps the picker re-rendering whenever
    // the user swaps map styles in the settings panel.
    static contextType = MowsContext;
    declare context: React.ContextType<typeof MowsContext>;

    private mapRef = createRef<MapLibre.Map>();
    private marker: MapLibre.Marker | null = null;
    // Set in componentWillUnmount so an in-flight `syncMarker` (which awaits
    // the lazily-loaded mapbox chunk) can bail after the await instead of
    // attaching a Marker to an already-destroyed map.
    private destroyed = false;
    // Held alongside the Marker so a style-mode change can repaint the
    // SVG in place without ripping the marker off the map.
    private markerEl: HTMLDivElement | null = null;
    private readonly latInputId: string;
    private readonly lngInputId: string;

    // Reading the field through a method call breaks the control-flow narrowing
    // that `syncMarker`'s earlier `if (this.marker) { … return; }` establishes:
    // TS keeps that `null` narrowing across the `await` (instance fields are not
    // reset at suspension points), so a direct re-read would be typed `null`
    // even though a concurrent call may have set the field meanwhile.
    private getMarker = (): MapLibre.Marker | null => this.marker;

    constructor(props: LocationPickerProps) {
        super(props);
        this.state = { internal: props.defaultValue ?? null };
        const uid = ++locationPickerInstanceCounter;
        this.latInputId = `mows-lp-lat-${uid}`;
        this.lngInputId = `mows-lp-lng-${uid}`;
    }

    componentDidMount = () => {
        // Re-arm the mount guard. React 18 StrictMode mounts → unmounts →
        // remounts the SAME class instance in dev: componentWillUnmount sets
        // `destroyed = true`, and without resetting it here that stale `true`
        // makes every later syncMarker() bail right after its async
        // loadMapbox() await, so the pin never attaches even though the map,
        // the value and the track are all live. (The GPX route still drew
        // because syncTrack has no destroyed guard — which is exactly why the
        // line showed but the marker did not.)
        this.destroyed = false;
        if (this.props.value !== undefined) {
            void this.syncMarker(this.props.value);
        } else if (this.state.internal) {
            void this.syncMarker(this.state.internal);
        }
    };

    componentDidUpdate = (
        prevProps: LocationPickerProps,
        prevState: LocationPickerState
    ) => {
        // Marker position update. In uncontrolled mode the previous point
        // must come from `prevState.internal`, NOT `this.state.internal` —
        // by the time componentDidUpdate runs, `this.state` already holds
        // the NEW value, so comparing against it would always report "no
        // change" and the pin would never appear or move on a map click.
        const current = this.activeValue();
        const previous =
            prevProps.value !== undefined ? prevProps.value : prevState.internal;
        if (current?.longitude !== previous?.longitude || current?.latitude !== previous?.latitude) {
            void this.syncMarker(current);
        }

        // Marker appearance update. Triggered by a context change since
        // PureComponent still re-renders on consumed-context changes; we
        // repaint the existing element's SVG in place rather than
        // tearing the Marker down.
        const desired = buildMarkerSvg(this.markerMode());
        if (this.markerEl && this.markerEl.innerHTML !== desired) {
            this.markerEl.innerHTML = desired;
        }

        // Route polyline update.
        if (prevProps.track !== this.props.track) {
            this.syncTrack(this.props.track);
        }
    };

    componentWillUnmount = () => {
        this.destroyed = true;
        if (this.marker) {
            this.marker.remove();
            this.marker = null;
        }
        this.markerEl = null;
    };

    private activeValue = (): PickedLocation | null => {
        return this.props.value !== undefined ? this.props.value : this.state.internal;
    };

    /** The style mode the marker halo keys off — a `mapStyle` prop override
     * wins over the context style, mirroring what `<Map>` itself renders. */
    private markerMode = (): `dark` | `light` | undefined => {
        return this.props.mapStyle?.mode ?? this.context?.currentMapStyle?.mode;
    };

    private handleMapLoad = (map: MapLibre.Map) => {
        // Stash the live map so syncMarker can attach the pin once the
        // first style is up. Don't use a Marker before this fires — the
        // map's `getContainer()` would race against the canvas being
        // mounted, which yields an off-by-one pixel position.
        (this.mapRef as { current: MapLibre.Map | null }).current = map;
        const seed = this.activeValue();
        if (seed) void this.syncMarker(seed);
        this.syncTrack(this.props.track);
        // A style swap wipes custom sources/layers; re-add the track afterwards.
        map.on(`style.load`, () => this.syncTrack(this.props.track));
    };

    /** Draw / update the optional route polyline as a GeoJSON line layer. */
    private syncTrack = (track: LocationPickerProps[`track`]) => {
        const map = this.mapRef.current;
        if (!map || !map.isStyleLoaded()) return;
        const coordinates = (track ?? []).map((p) => [p[0], p[1]]);
        const data: GeoJSON.Feature<GeoJSON.LineString> = {
            type: `Feature`,
            properties: {},
            geometry: { type: `LineString`, coordinates },
        };
        const existing = map.getSource(TRACK_SOURCE_ID) as MapLibre.GeoJSONSource | undefined;
        if (existing) {
            existing.setData(data);
            return;
        }
        if (coordinates.length === 0) return; // nothing to draw yet
        map.addSource(TRACK_SOURCE_ID, { type: `geojson`, data });
        // A dark casing under an amber line so the route reads on any tile —
        // matches the marker palette.
        map.addLayer({
            id: TRACK_CASING_LAYER,
            type: `line`,
            source: TRACK_SOURCE_ID,
            layout: { "line-cap": `round`, "line-join": `round` },
            paint: { "line-color": `#0a0a0a`, "line-width": 5, "line-opacity": 0.5 },
        });
        map.addLayer({
            id: TRACK_LINE_LAYER,
            type: `line`,
            source: TRACK_SOURCE_ID,
            layout: { "line-cap": `round`, "line-join": `round` },
            paint: { "line-color": MARKER_FILL, "line-width": 3 },
        });
    };

    /** Single write path for every input source (map click, clear button,
     * lat / lng keyboard fields): keep uncontrolled state in sync and always
     * notify the caller. */
    private commitValue = (next: PickedLocation | null) => {
        if (this.props.value === undefined) {
            this.setState({ internal: next });
        }
        this.props.onChange?.(next);
    };

    private handleMapClick = (event: PickedLocation) => {
        this.commitValue(event);
    };

    private handleClear = () => {
        this.commitValue(null);
    };

    // Keyboard entry path. NumberInput gives keyboard-only and
    // screen-reader users a way to produce a value that a canvas click
    // cannot. Clearing either field clears the whole selection; the
    // partner coordinate defaults to 0 when a value is entered before the
    // other has been set.
    private handleLatitudeInput = (latitude: number | null) => {
        if (latitude === null) {
            this.commitValue(null);
            return;
        }
        const current = this.activeValue();
        this.commitValue({ latitude, longitude: current?.longitude ?? 0 });
    };

    private handleLongitudeInput = (longitude: number | null) => {
        if (longitude === null) {
            this.commitValue(null);
            return;
        }
        const current = this.activeValue();
        this.commitValue({ latitude: current?.latitude ?? 0, longitude });
    };

    private syncMarker = async (next: PickedLocation | null) => {
        const map = this.mapRef.current;
        if (!map) return;
        if (!next) {
            if (this.marker) {
                this.marker.remove();
                this.marker = null;
                this.markerEl = null;
            }
            return;
        }
        const lngLat: [number, number] = [next.longitude, next.latitude];
        if (this.marker) {
            this.marker.setLngLat(lngLat);
            return;
        }
        const mapboxNs = await loadMapbox();
        // The chunk load is async: several things can have happened while we
        // awaited it. (1) The component unmounted — bail so we don't attach a
        // Marker to a destroyed map. (2) The map ref changed. (3) A concurrent
        // syncMarker call (e.g. two quick clicks on first use) already built
        // the Marker while both were awaiting — re-check `this.marker` so the
        // second caller reuses it via setLngLat instead of orphaning the first.
        if (this.destroyed || this.mapRef.current !== map) return;
        // Re-read the field after the await via `getMarker()`: a concurrent
        // `syncMarker` may have built the Marker while we were suspended.
        const existingMarker = this.getMarker();
        if (existingMarker) {
            existingMarker.setLngLat(lngLat);
            return;
        }
        const el = document.createElement(`div`);
        el.className = `flex h-7 w-7 items-center justify-center`;
        el.innerHTML = buildMarkerSvg(this.markerMode());
        this.markerEl = el;
        // Anchor `bottom` so the tip of the pin sits at the picked
        // coordinates, not its centroid.
        this.marker = new mapboxNs.Marker({ element: el, anchor: `bottom` })
            .setLngLat(lngLat)
            .addTo(map);
    };

    render = () => {
        const { className, style, height = 400, clearable = true, initialView } = this.props;
        const value = this.activeValue();
        const t = this.context?.t.locationPicker ?? baseEnglishTranslation.locationPicker;
        const readoutLabel = value
            ? `${t.latitude} ${value.latitude.toFixed(5)}, ${t.longitude} ${value.longitude.toFixed(5)}`
            : undefined;

        const view: MapView = value
            ? {
                  longitude: value.longitude,
                  latitude: value.latitude,
                  zoom: initialView?.zoom ?? 6,
                  bearing: initialView?.bearing,
                  pitch: initialView?.pitch
              }
            : initialView ?? { longitude: 0, latitude: 0, zoom: 1 };

        return (
            <div
                className={cn(`LocationPicker flex w-full flex-col gap-2`, className)}
                style={style}
            >
                <div
                    className={`w-full overflow-hidden rounded-md border`}
                    style={{ height }}
                >
                    <Map
                        mapStyle={this.props.mapStyle}
                        initialView={view}
                        onLoad={this.handleMapLoad}
                        onClick={this.handleMapClick}
                    />
                </div>
                <div className={`flex flex-col gap-2 sm:flex-row`}>
                    <div className={`flex flex-1 flex-col gap-1`}>
                        <label
                            htmlFor={this.latInputId}
                            className={`text-muted-foreground text-xs`}
                        >
                            {t.latitude}
                        </label>
                        <NumberInput
                            id={this.latInputId}
                            value={value ? value.latitude : null}
                            onChange={this.handleLatitudeInput}
                            integerOnly={false}
                            hideStepper
                            min={-90}
                            max={90}
                        />
                    </div>
                    <div className={`flex flex-1 flex-col gap-1`}>
                        <label
                            htmlFor={this.lngInputId}
                            className={`text-muted-foreground text-xs`}
                        >
                            {t.longitude}
                        </label>
                        <NumberInput
                            id={this.lngInputId}
                            value={value ? value.longitude : null}
                            onChange={this.handleLongitudeInput}
                            integerOnly={false}
                            hideStepper
                            min={-180}
                            max={180}
                        />
                    </div>
                </div>
                <div
                    className={`flex items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-sm`}
                    role={`status`}
                    aria-live={`polite`}
                    aria-atomic
                >
                    <div className={`flex min-w-0 items-center gap-2`}>
                        <MapPin className={`h-4 w-4 shrink-0 text-primary`} aria-hidden />
                        {value ? (
                            <span
                                className={`truncate font-mono text-xs`}
                                aria-label={readoutLabel}
                            >
                                {value.latitude.toFixed(5)}, {value.longitude.toFixed(5)}
                            </span>
                        ) : (
                            <span className={`text-muted-foreground`}>{t.emptyHint}</span>
                        )}
                    </div>
                    {clearable && value && (
                        <Button
                            variant={`ghost`}
                            size={`sm`}
                            onClick={this.handleClear}
                            aria-label={t.clear}
                        >
                            <X className={`h-4 w-4`} />
                        </Button>
                    )}
                </div>
            </div>
        );
    };
}
