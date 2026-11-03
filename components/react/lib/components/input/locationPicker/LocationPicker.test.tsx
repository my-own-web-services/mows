import "@testing-library/jest-dom/vitest";
import { StrictMode } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { defaultCodeThemes } from "../../../lib/codeThemes";
import baseEn from "../../../lib/languages/en-US/default";
import { defaultMapStyles } from "../../../lib/mapStyles";
import { ActionManager } from "../../../lib/mowsContext/ActionManager";
import { HotkeyManager } from "../../../lib/mowsContext/HotkeyManager";
import {
    defaultCodeEditorSettings,
    defaultToastSettings,
    MowsContext,
    type MowsContextType
} from "../../../lib/mowsContext/MowsContext";

// LocationPicker doesn't talk to mapbox/maplibre directly — it goes
// through <Map>. Stub Map out so we can assert the picker's behaviour
// without bringing maplibre-gl into jsdom.
interface MapStub {
    onClick?: (event: { longitude: number; latitude: number }) => void;
    onLoad?: (map: unknown) => void;
    mapStyle?: { id: string; mode?: string };
}
const { mapStubs } = vi.hoisted(() => ({ mapStubs: [] as MapStub[] }));

// A faithful stand-in for the subset of the maplibre `Map` API that
// LocationPicker touches once the map has loaded: `handleMapLoad` registers
// a `style.load` listener and calls `syncTrack`, which probes
// `isStyleLoaded()` and (when a track is present) manages a GeoJSON source +
// line layers. The fake keeps a tiny in-memory source registry so
// `getSource` round-trips whatever `addSource` recorded, matching the real
// map closely enough for the picker's code paths.
const { makeFakeMap } = vi.hoisted(() => ({
    makeFakeMap: () => {
        const sources = new Map<string, { setData: (data: unknown) => void }>();
        return {
            on: (_event: string, _cb: () => void) => undefined,
            isStyleLoaded: () => true,
            getSource: (id: string) => sources.get(id),
            addSource: (id: string, _source: unknown) => {
                sources.set(id, { setData: () => undefined });
            },
            addLayer: (_layer: { id: string }) => undefined
        };
    }
}));

vi.mock(`@/components/map/Map`, () => {
    const FakeMap = (props: MapStub) => {
        mapStubs.push(props);
        // Fire onLoad asynchronously the same way maplibre would, so
        // the picker's syncMarker path runs.
        queueMicrotask(() => props.onLoad?.(makeFakeMap() as unknown));
        return <div data-testid={`map-stub`} />;
    };
    return { default: FakeMap };
});

// LocationPicker also imports loadMapbox to create the pin marker.
// Stub the loader + a fake Marker class so we can observe the marker's
// lifecycle without WebGL.
interface MarkerStub {
    lngLat: [number, number] | null;
    added: boolean;
    removed: boolean;
    element: HTMLElement | null;
}
const { markers } = vi.hoisted(() => ({ markers: [] as MarkerStub[] }));

vi.mock(`@/components/map/mapboxModule`, () => {
    class FakeMarker {
        record: MarkerStub;
        constructor(opts: { element: HTMLElement }) {
            this.record = {
                lngLat: null,
                added: false,
                removed: false,
                element: opts.element
            };
            markers.push(this.record);
        }
        setLngLat(lngLat: [number, number]) {
            this.record.lngLat = lngLat;
            return this;
        }
        addTo() {
            this.record.added = true;
            return this;
        }
        remove() {
            this.record.removed = true;
        }
    }
    return { loadMapbox: () => Promise.resolve({ Marker: FakeMarker }) };
});

import LocationPicker from "./LocationPicker";

const buildContext = (
    overrides: Partial<MowsContextType> = {}
): MowsContextType => {
    const am = new ActionManager({ recentActionsStorageKey: `lp`, maxRecentActions: 5 });
    const hm = new HotkeyManager(am, { configStorageKey: `lp-hk`, defaultHotkeys: {} });
    return {
        auth: {} as never,
        authConfigured: false,
        mowsUser: null,
        storagePrefix: `lp`,
        setTheme: () => Promise.resolve(),
        currentTheme: { id: `light`, name: `Light` },
        setLanguage: () => undefined,
        t: baseEn,
        currentLanguage: undefined,
        themes: [],
        languages: [],
        actionManager: am,
        hotkeyManager: hm,
        currentlyOpenModal: undefined,
        changeActiveModal: () => undefined,
        codeThemes: defaultCodeThemes,
        currentCodeTheme: defaultCodeThemes[0],
        setCodeTheme: () => undefined,
        codeEditorSettings: defaultCodeEditorSettings,
        setCodeEditorSettings: () => undefined,
        toastSettings: defaultToastSettings,
        setToastSettings: () => undefined,
        mapStyles: defaultMapStyles,
        currentMapStyle: defaultMapStyles[0],
        setMapStyle: () => undefined,
        ...overrides
    } as unknown as MowsContextType;
};

const renderPicker = (
    props: Partial<React.ComponentProps<typeof LocationPicker>> = {},
    contextOverrides: Partial<MowsContextType> = {}
) =>
    render(
        <MowsContext.Provider value={buildContext(contextOverrides)}>
            <LocationPicker {...props} />
        </MowsContext.Provider>
    );

describe(`<LocationPicker>`, () => {
    it(`renders the map stub and the empty-state hint`, () => {
        mapStubs.length = 0;
        markers.length = 0;
        renderPicker();
        expect(screen.getByTestId(`map-stub`)).toBeInTheDocument();
        expect(
            screen.getByText(`Click the map to pick a location`)
        ).toBeInTheDocument();
    });

    it(`uncontrolled: a map click updates the internal value and shows the readout`, () => {
        mapStubs.length = 0;
        markers.length = 0;
        renderPicker();
        const stub = mapStubs.at(-1)!;
        act(() => stub.onClick?.({ longitude: 13.4, latitude: 52.5 }));
        expect(screen.getByText(/52\.50000, 13\.40000/)).toBeInTheDocument();
    });

    it(`controlled: a map click fires onChange but leaves the visible value alone`, () => {
        mapStubs.length = 0;
        markers.length = 0;
        const onChange = vi.fn();
        renderPicker({ value: null, onChange });
        act(() => mapStubs.at(-1)!.onClick?.({ longitude: 5, latitude: 6 }));
        expect(onChange).toHaveBeenCalledWith({ longitude: 5, latitude: 6 });
        // Visible value didn't change because `value` is still null.
        expect(
            screen.getByText(`Click the map to pick a location`)
        ).toBeInTheDocument();
    });

    it(`the Clear button resets the picked value to null`, async () => {
        const user = userEvent.setup();
        mapStubs.length = 0;
        markers.length = 0;
        const onChange = vi.fn();
        renderPicker({ defaultValue: { longitude: 1, latitude: 2 }, onChange });
        await user.click(
            screen.getByRole(`button`, { name: `Clear picked location` })
        );
        expect(onChange).toHaveBeenLastCalledWith(null);
        expect(
            screen.getByText(`Click the map to pick a location`)
        ).toBeInTheDocument();
    });

    it(`mounts a pin marker on the map once the first value is set`, async () => {
        mapStubs.length = 0;
        markers.length = 0;
        renderPicker({ defaultValue: { longitude: 1, latitude: 2 } });
        // onLoad fires via queueMicrotask, then syncMarker awaits loadMapbox.
        await new Promise((resolve) => setTimeout(resolve, 0));
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(markers.length).toBeGreaterThanOrEqual(1);
        expect(markers[0]!.lngLat).toEqual([1, 2]);
        expect(markers[0]!.added).toBe(true);
    });

    const flushMarkerAsync = async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        await new Promise((resolve) => setTimeout(resolve, 0));
    };

    it(`paints the marker against a light map style with a dark halo`, async () => {
        mapStubs.length = 0;
        markers.length = 0;
        const lightStyle = defaultMapStyles.find((s) => s.mode === `light`)!;
        renderPicker(
            { defaultValue: { longitude: 1, latitude: 2 } },
            { currentMapStyle: lightStyle }
        );
        await flushMarkerAsync();
        const svg = markers[0]!.element!.querySelector(`svg`);
        expect(svg).not.toBeNull();
        expect(svg!.getAttribute(`data-map-mode`)).toBe(`light`);
        const path = svg!.querySelector(`path`)!;
        // Amber fill is the same in both modes — it's the high-contrast colour.
        expect(path.getAttribute(`fill`)?.toLowerCase()).toBe(`#f59e0b`);
        // On a light tile, the halo must be dark to stay legible.
        expect(path.getAttribute(`stroke`)?.toLowerCase()).toBe(`#0a0a0a`);
    });

    it(`paints the marker against a dark map style with a light halo`, async () => {
        mapStubs.length = 0;
        markers.length = 0;
        const darkStyle = defaultMapStyles.find((s) => s.mode === `dark`)!;
        renderPicker(
            { defaultValue: { longitude: 1, latitude: 2 } },
            { currentMapStyle: darkStyle }
        );
        await flushMarkerAsync();
        const svg = markers[0]!.element!.querySelector(`svg`);
        expect(svg).not.toBeNull();
        expect(svg!.getAttribute(`data-map-mode`)).toBe(`dark`);
        const path = svg!.querySelector(`path`)!;
        expect(path.getAttribute(`fill`)?.toLowerCase()).toBe(`#f59e0b`);
        // On a dark tile, the halo flips to a light tone for contrast.
        expect(path.getAttribute(`stroke`)?.toLowerCase()).toBe(`#ffffff`);
    });

    it(`repaints the marker halo when the active map style changes`, async () => {
        mapStubs.length = 0;
        markers.length = 0;
        const lightStyle = defaultMapStyles.find((s) => s.mode === `light`)!;
        const darkStyle = defaultMapStyles.find((s) => s.mode === `dark`)!;
        const Harness = (props: { style: typeof lightStyle }) => (
            <MowsContext.Provider
                value={buildContext({ currentMapStyle: props.style })}
            >
                <LocationPicker defaultValue={{ longitude: 1, latitude: 2 }} />
            </MowsContext.Provider>
        );
        const view = render(<Harness style={lightStyle} />);
        await flushMarkerAsync();
        const el = markers[0]!.element!;
        expect(el.querySelector(`path`)!.getAttribute(`stroke`)?.toLowerCase()).toBe(
            `#0a0a0a`
        );
        view.rerender(<Harness style={darkStyle} />);
        // Same Marker, same element — only the inner SVG is repainted.
        expect(markers.length).toBe(1);
        expect(el.querySelector(`path`)!.getAttribute(`stroke`)?.toLowerCase()).toBe(
            `#ffffff`
        );
        expect(el.querySelector(`svg`)!.getAttribute(`data-map-mode`)).toBe(`dark`);
    });

    it(`uncontrolled: a map click mounts the pin marker (regression: prevState in componentDidUpdate)`, async () => {
        // Guards the componentDidUpdate bug where `previous` was read from
        // `this.state.internal` (already the new value) so `syncMarker` was
        // never called after an uncontrolled click — the readout updated but
        // no pin ever appeared.
        mapStubs.length = 0;
        markers.length = 0;
        renderPicker();
        await flushMarkerAsync();
        const stub = mapStubs.at(-1)!;
        act(() => stub.onClick?.({ longitude: 13.4, latitude: 52.5 }));
        await flushMarkerAsync();
        expect(markers.length).toBeGreaterThanOrEqual(1);
        expect(markers[0]!.lngLat).toEqual([13.4, 52.5]);
        expect(markers[0]!.added).toBe(true);
    });

    it(`keyboard: typing into the latitude / longitude fields produces a value without touching the map`, async () => {
        const user = userEvent.setup();
        mapStubs.length = 0;
        markers.length = 0;
        const onChange = vi.fn();
        renderPicker({ onChange });
        const lat = screen.getByLabelText(baseEn.locationPicker.latitude);
        const lng = screen.getByLabelText(baseEn.locationPicker.longitude);
        await user.click(lat);
        await user.keyboard(`52.5`);
        await user.click(lng);
        await user.keyboard(`13.4`);
        await user.tab();
        expect(onChange).toHaveBeenLastCalledWith({ latitude: 52.5, longitude: 13.4 });
        expect(screen.getByText(/52\.50000, 13\.40000/)).toBeInTheDocument();
    });

    it(`clearing a coordinate field via keyboard resets the whole selection`, async () => {
        const user = userEvent.setup();
        mapStubs.length = 0;
        markers.length = 0;
        const onChange = vi.fn();
        renderPicker({ defaultValue: { longitude: 13.4, latitude: 52.5 }, onChange });
        const lat = screen.getByLabelText(baseEn.locationPicker.latitude);
        await user.clear(lat);
        await user.tab();
        expect(onChange).toHaveBeenLastCalledWith(null);
        expect(screen.getByText(baseEn.locationPicker.emptyHint)).toBeInTheDocument();
    });

    it(`readout is a polite live region that labels the picked coordinates for AT`, () => {
        mapStubs.length = 0;
        markers.length = 0;
        renderPicker();
        act(() =>
            mapStubs.at(-1)!.onClick?.({ longitude: 13.4, latitude: 52.5 })
        );
        const status = screen.getByRole(`status`);
        expect(status).toHaveAttribute(`aria-live`, `polite`);
        expect(
            screen.getByLabelText(
                `${baseEn.locationPicker.latitude} 52.50000, ${baseEn.locationPicker.longitude} 13.40000`
            )
        ).toBeInTheDocument();
    });

    it(`two rapid clicks during the mapbox chunk load add exactly one marker (no orphan)`, async () => {
        mapStubs.length = 0;
        markers.length = 0;
        renderPicker();
        await flushMarkerAsync();
        const stub = mapStubs.at(-1)!;
        // Two clicks in quick succession: both syncMarker calls await
        // loadMapbox with `this.marker === null`. Without the post-await
        // re-check the second call would construct a second Marker and orphan
        // the first (added to the map, no handle to remove). With the fix the
        // second caller reuses the marker via setLngLat.
        act(() => {
            stub.onClick?.({ longitude: 1, latitude: 2 });
            stub.onClick?.({ longitude: 3, latitude: 4 });
        });
        await flushMarkerAsync();
        const added = markers.filter((m) => m.added && !m.removed);
        expect(added.length).toBe(1);
        // The surviving marker reflects the latest click.
        expect(added[0]!.lngLat).toEqual([3, 4]);
    });

    it(`does not attach a marker after unmount when the chunk resolves late`, async () => {
        mapStubs.length = 0;
        markers.length = 0;
        const { unmount } = renderPicker({ defaultValue: { longitude: 1, latitude: 2 } });
        // Unmount immediately — before the queued onLoad / loadMapbox await
        // settles. The destroyed guard must stop syncMarker from adding a
        // marker to the torn-down map.
        unmount();
        await flushMarkerAsync();
        const added = markers.filter((m) => m.added && !m.removed);
        expect(added.length).toBe(0);
    });

    it(`forwards a mapStyle prop to <Map> and keys the marker halo off it — works WITHOUT a MowsProvider`, async () => {
        // Regression for provider-free consumers (aeterna islands): without
        // a MowsProvider there is no `currentMapStyle` on context, so the
        // map used to come up style-less and render its error state. The
        // prop must reach <Map> verbatim and drive the marker halo.
        mapStubs.length = 0;
        markers.length = 0;
        const darkStyle = defaultMapStyles.find((s) => s.mode === `dark`)!;
        render(
            <LocationPicker
                mapStyle={darkStyle}
                defaultValue={{ longitude: 1, latitude: 2 }}
            />
        );
        expect(mapStubs.at(-1)!.mapStyle).toBe(darkStyle);
        await flushMarkerAsync();
        const svg = markers[0]!.element!.querySelector(`svg`)!;
        expect(svg.getAttribute(`data-map-mode`)).toBe(`dark`);
        expect(
            svg.querySelector(`path`)!.getAttribute(`stroke`)?.toLowerCase()
        ).toBe(`#ffffff`);
    });

    it(`attaches the pin under React 18 StrictMode instance reuse (regression: stale destroyed flag)`, async () => {
        // React 18 StrictMode mounts → unmounts → REMOUNTS the same class
        // instance in dev. componentWillUnmount flips the private `destroyed`
        // flag; the remount must clear it again. Before the fix the flag stayed
        // true, so the post-load syncMarker bailed after its loadMapbox await
        // and the pin never appeared even though the map + value were live (the
        // GPX route still drew because syncTrack has no destroyed guard).
        mapStubs.length = 0;
        markers.length = 0;
        render(
            <StrictMode>
                <MowsContext.Provider value={buildContext()}>
                    <LocationPicker value={{ longitude: 7, latitude: 8 }} />
                </MowsContext.Provider>
            </StrictMode>
        );
        await flushMarkerAsync();
        const added = markers.filter((m) => m.added && !m.removed);
        expect(added.length).toBeGreaterThanOrEqual(1);
        expect(added.at(-1)!.lngLat).toEqual([7, 8]);
    });
});
