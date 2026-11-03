import { ImageOff } from "lucide-react";
import * as React from "react";
import { PureComponent, type CSSProperties } from "react";
import { cn } from "../../../../../lib/utils";
import { MowsContext } from "../../../../../lib/mowsContext/MowsContext";
import { Skeleton } from "../../../../ui/skeleton";

const DEFAULT_STRINGS = {
    loadError: `Image failed to load`
};

const MIN_SCALE = 1;
const MAX_SCALE = 8;
const WHEEL_ZOOM_FACTOR = 1.2;
const KEYBOARD_ZOOM_FACTOR = 1.5;
const DOUBLE_CLICK_SCALE = 2.5;

export interface ImageViewerSource {
    /** MIME type the browser gates the <source> on, e.g. `image/avif`. */
    readonly type: string;
    /** Candidate set for that format, same syntax as the img srcSet. */
    readonly srcSet: string;
}

export interface ImageViewerProps {
    readonly className?: string;
    readonly style?: CSSProperties;
    readonly src: string;
    /**
     * Responsive candidates forwarded verbatim onto the underlying <img>.
     * Consumers with a server-generated size ladder (galleries) pass both so
     * the browser picks the cheapest sufficient file.
     */
    readonly srcSet?: string;
    readonly sizes?: string;
    /**
     * Format-gated candidate sets rendered as <source> elements inside a
     * <picture> wrapper, in the given order (put the preferred modern format
     * first, e.g. AVIF; `srcSet`/`src` on the img remain the universal
     * fallback). The shared `sizes` applies to every source. Without this
     * prop no <picture> wrapper is rendered at all.
     */
    readonly sources?: ReadonlyArray<ImageViewerSource>;
    readonly alt?: string;
    readonly width?: number;
    readonly height?: number;
    /**
     * Rendered underneath the image while it loads (e.g. a thumbhash
     * canvas). Takes precedence over the built-in Skeleton; removed as soon
     * as the image reports load or error.
     */
    readonly placeholder?: React.ReactNode;
    /**
     * Hint that this viewer is one of many on screen (lists, strips,
     * galleries). Switches the underlying <img> to native lazy loading
     * + async decoding so off-screen images don't block paint, and uses
     * `low` fetch priority so the browser de-prioritises them against
     * primary content. `width` / `height`, when provided, are forwarded
     * as intrinsic attributes so the layout reserves space before the
     * pixels arrive.
     */
    readonly embedded?: boolean;
    /**
     * Zoom/pan mode for detail views: wheel and pinch zoom around the
     * pointer, drag to pan, double-click toggles 2.5×, keyboard +/−/0.
     * The transform resets whenever `src` changes. Mutually sensible with
     * `embedded={false}` (a zoomable image is the primary content).
     */
    readonly interactive?: boolean;
    /** Observes the effective zoom factor (interactive mode only). */
    readonly onScaleChange?: (scale: number) => void;
}

interface ImageViewerState {
    readonly status: `loading` | `loaded` | `error`;
    readonly scale: number;
    readonly translateX: number;
    readonly translateY: number;
}

const RESTING_VIEW = { scale: 1, translateX: 0, translateY: 0 } as const;

export default class ImageViewer extends PureComponent<ImageViewerProps, ImageViewerState> {
    // Picks up the translated `imageViewer` strings when rendered inside a
    // <MowsProvider>; falls back to the built-in English DEFAULT_STRINGS.
    static contextType = MowsContext;
    declare context: React.ContextType<typeof MowsContext>;

    state: ImageViewerState = { status: `loading`, ...RESTING_VIEW };

    private containerRef = React.createRef<HTMLDivElement>();
    /** Active pointers for pan (1) and pinch (2); id → last position. */
    private pointers = new Map<number, { x: number; y: number }>();
    private lastPinchDistance: number | null = null;

    componentDidUpdate = (prev: ImageViewerProps): void => {
        // A new source resets the load lifecycle AND the viewport so a
        // previously-failed or zoomed image starts fresh after a src swap.
        if (prev.src !== this.props.src) {
            this.setState({ status: `loading`, ...RESTING_VIEW });
        }
    };

    private handleLoad = (): void => {
        if (this.state.status !== `loaded`) this.setState({ status: `loaded` });
    };
    private handleError = (): void => {
        if (this.state.status !== `error`) this.setState({ status: `error` });
    };

    private setView = (scale: number, translateX: number, translateY: number): void => {
        const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
        // At rest the image must sit exactly in its layout box.
        const next =
            clamped === MIN_SCALE
                ? { scale: MIN_SCALE, translateX: 0, translateY: 0 }
                : { scale: clamped, translateX, translateY };
        this.setState(next);
        if (next.scale !== this.state.scale) this.props.onScaleChange?.(next.scale);
    };

    /** Zooms by `factor` keeping the container point (cx, cy) fixed. */
    private zoomAround = (factor: number, cx: number, cy: number): void => {
        const { scale, translateX, translateY } = this.state;
        const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * factor));
        const applied = next / scale;
        this.setView(
            next,
            cx - (cx - translateX) * applied,
            cy - (cy - translateY) * applied
        );
    };

    private containerPoint = (clientX: number, clientY: number): { x: number; y: number } => {
        const rect = this.containerRef.current?.getBoundingClientRect();
        return {
            x: clientX - (rect?.left ?? 0) - (rect?.width ?? 0) / 2,
            y: clientY - (rect?.top ?? 0) - (rect?.height ?? 0) / 2
        };
    };

    private handleWheel = (event: React.WheelEvent): void => {
        event.preventDefault();
        const { x, y } = this.containerPoint(event.clientX, event.clientY);
        this.zoomAround(event.deltaY < 0 ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR, x, y);
    };

    private handleDoubleClick = (event: React.MouseEvent): void => {
        const { x, y } = this.containerPoint(event.clientX, event.clientY);
        if (this.state.scale > MIN_SCALE) {
            this.setView(MIN_SCALE, 0, 0);
        } else {
            this.zoomAround(DOUBLE_CLICK_SCALE, x, y);
        }
    };

    private handlePointerDown = (event: React.PointerEvent): void => {
        (event.target as Element).setPointerCapture?.(event.pointerId);
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    };

    private handlePointerMove = (event: React.PointerEvent): void => {
        const previous = this.pointers.get(event.pointerId);
        if (!previous) return;
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const points = [...this.pointers.values()];
        if (points.length === 2) {
            // Pinch: zoom by the distance ratio around the midpoint.
            const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
            if (this.lastPinchDistance !== null && this.lastPinchDistance > 0) {
                const mid = this.containerPoint(
                    (points[0].x + points[1].x) / 2,
                    (points[0].y + points[1].y) / 2
                );
                this.zoomAround(distance / this.lastPinchDistance, mid.x, mid.y);
            }
            this.lastPinchDistance = distance;
        } else if (points.length === 1 && this.state.scale > MIN_SCALE) {
            event.preventDefault();
            this.setView(
                this.state.scale,
                this.state.translateX + (event.clientX - previous.x),
                this.state.translateY + (event.clientY - previous.y)
            );
        }
    };

    private handlePointerEnd = (event: React.PointerEvent): void => {
        this.pointers.delete(event.pointerId);
        if (this.pointers.size < 2) this.lastPinchDistance = null;
    };

    private handleKeyDown = (event: React.KeyboardEvent): void => {
        if (event.key === `+` || event.key === `=`) {
            event.preventDefault();
            this.zoomAround(KEYBOARD_ZOOM_FACTOR, 0, 0);
        } else if (event.key === `-`) {
            event.preventDefault();
            this.zoomAround(1 / KEYBOARD_ZOOM_FACTOR, 0, 0);
        } else if (event.key === `0`) {
            event.preventDefault();
            this.setView(MIN_SCALE, 0, 0);
        }
    };

    /** The img, optionally wrapped in a <picture> when `sources` are given.
     * `contents` keeps the wrapper out of the flex layout so the img stays
     * the direct visual child either way. */
    private renderImage = (): React.ReactNode => {
        const { src, srcSet, sizes, sources, alt, width, height, embedded, interactive } =
            this.props;
        const { scale, translateX, translateY } = this.state;
        const image = (
            <img
                src={src}
                srcSet={srcSet}
                sizes={sizes}
                loading={embedded ? `lazy` : `eager`}
                decoding={embedded ? `async` : undefined}
                fetchPriority={embedded ? `low` : undefined}
                width={width}
                height={height}
                draggable={false}
                alt={alt ?? ``}
                onLoad={this.handleLoad}
                onError={this.handleError}
                // Dynamic transform from pointer math — the one
                // legitimate inline-style case (not themeable).
                style={
                    interactive
                        ? {
                              transform: `translate(${translateX}px, ${translateY}px) scale(${scale})`,
                              transformOrigin: `center center`,
                              transition:
                                  this.pointers.size > 0 ? undefined : `transform 120ms ease-out`
                          }
                        : undefined
                }
                className={`max-h-full max-w-full object-contain`}
            />
        );
        if (!sources || sources.length === 0) return image;
        return (
            <picture className={`contents`}>
                {sources.map((source) => (
                    <source
                        key={source.type}
                        type={source.type}
                        srcSet={source.srcSet}
                        sizes={sizes}
                    />
                ))}
                {image}
            </picture>
        );
    };

    render = () => {
        const { alt, width, height, interactive, placeholder } = this.props;
        const { status, scale } = this.state;
        const t = { ...DEFAULT_STRINGS, ...(this.context?.t?.imageViewer ?? {}) };
        // A skeleton is only shown when the intrinsic size is known — otherwise
        // we'd reserve an arbitrary box that jumps when the real image lands.
        // A caller-supplied placeholder (thumbhash) always wins over it.
        const showPlaceholder = status === `loading` && placeholder !== undefined;
        const showSkeleton =
            status === `loading` &&
            placeholder === undefined &&
            width !== undefined &&
            height !== undefined;
        const zoomed = interactive === true && scale > MIN_SCALE;
        const interactiveHandlers = interactive
            ? {
                  onWheel: this.handleWheel,
                  onDoubleClick: this.handleDoubleClick,
                  onPointerDown: this.handlePointerDown,
                  onPointerMove: this.handlePointerMove,
                  onPointerUp: this.handlePointerEnd,
                  onPointerCancel: this.handlePointerEnd,
                  onKeyDown: this.handleKeyDown,
                  tabIndex: 0,
                  "aria-label": alt
              }
            : {};
        return (
            <div
                ref={this.containerRef}
                style={{ ...this.props.style }}
                className={cn(
                    `ImageViewer relative flex h-full w-full items-center justify-center`,
                    interactive &&
                        `touch-none select-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring`,
                    interactive && (zoomed ? `cursor-grab` : `cursor-zoom-in`),
                    this.props.className
                )}
                {...interactiveHandlers}
            >
                {status === `error` ? (
                    <div
                        role={`img`}
                        aria-label={alt || t.loadError}
                        className={`flex flex-col items-center justify-center gap-2 p-4 text-center text-muted-foreground`}
                    >
                        <ImageOff className={`size-8 text-destructive`} />
                        <span className={`block max-w-full truncate text-sm`}>{t.loadError}</span>
                    </div>
                ) : (
                    this.renderImage()
                )}
                {showPlaceholder && (
                    <div aria-hidden className={`pointer-events-none absolute inset-0`}>
                        {placeholder}
                    </div>
                )}
                {showSkeleton && <Skeleton className={`absolute inset-0 rounded-none`} />}
            </div>
        );
    };
}
