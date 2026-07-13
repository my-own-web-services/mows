import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type TimelineStatus = `default` | `success` | `warning` | `error` | `info`;

interface TimelineRange {
    /** Start of the range, in epoch milliseconds (UTC). */
    from: number;
    /** End of the range, in epoch milliseconds (UTC). */
    to: number;
}

type TimeInput = number | Date | string;

interface TimelineEvent {
    /** Stable identifier — used as React key and passed to `onEventClick`. */
    id: string;
    /**
     * Event start. Accepts an epoch ms number, a `Date`, or anything
     * `new Date(...)` accepts (ISO strings, etc.). Converted to epoch ms
     * internally.
     */
    timestamp: TimeInput;
    /**
     * Optional end. When present, the event is rendered as a range bar
     * spanning `[timestamp, endTimestamp]`. When absent, the event is a
     * point marker at `timestamp`.
     */
    endTimestamp?: TimeInput;
    /** Label that appears above the marker when there's room. */
    title?: React.ReactNode;
    /**
     * Longer text. A string description is appended to the marker's native
     * hover tooltip (after the title) and used as the button's accessible
     * name when no string `title` is set.
     */
    description?: React.ReactNode;
    /** Drives marker colour. */
    status?: TimelineStatus;
    /** Replaces the dot/bar marker with an icon (rendered in a 24×24 chip). */
    icon?: React.ReactNode;
}

interface TimelineLabels {
    resetZoom: string;
    /** Accessible name for the scrubber group as a whole. */
    scrubber: string;
    /**
     * Accessible name for the pan slider (the thumb body). Arrow keys pan
     * the visible window; Home/End jump it to the start/end of the full
     * range.
     */
    pan: string;
    /** Accessible name for the left resize (zoom) slider. */
    leftHandle: string;
    /** Accessible name for the right resize (zoom) slider. */
    rightHandle: string;
    /**
     * Accessible name for the playhead slider. Arrow keys move the
     * current time; Home/End jump it to the start/end of the full range.
     */
    playhead: string;
}

const DEFAULT_LABELS: TimelineLabels = {
    resetZoom: `Reset zoom`,
    scrubber: `Timeline scrubber — drag to pan, drag the edges to zoom`,
    pan: `Pan the visible time window`,
    leftHandle: `Zoom the start of the visible window`,
    rightHandle: `Zoom the end of the visible window`,
    playhead: `Current time`
};

// Keyboard step sizes, expressed as a fraction of the current view span so
// the same key press feels proportionate at every zoom level.
const ARROW_STEP_FRACTION = 0.05;
const PAGE_STEP_FRACTION = 0.25;

// A slider that carries raw epoch-millisecond `aria-valuenow` values is
// unusable to a screen reader ("1767225600000"). Every timeline slider
// pairs its numeric value with a human-readable `aria-valuetext`.
const formatAriaTime = (ms: number): string =>
    new Date(ms).toLocaleString(undefined, {
        dateStyle: `medium`,
        timeStyle: `short`
    });

interface TimelineProps
    extends Omit<React.HTMLAttributes<HTMLDivElement>, `onChange` | `title`> {
    /** Earliest possible time. The scrubber spans `[from, to]`. */
    from: TimeInput;
    /** Latest possible time. The scrubber spans `[from, to]`. */
    to: TimeInput;
    /** Events to plot on the track. Order is not significant. */
    events?: ReadonlyArray<TimelineEvent>;
    /**
     * Controlled visible range. When provided, the component will not
     * update its own view range — supply `onViewRangeChange` to react to
     * pan/zoom gestures.
     */
    viewRange?: TimelineRange;
    /**
     * Initial visible range for the uncontrolled mode. Defaults to the
     * full `[from, to]` window.
     */
    defaultViewRange?: TimelineRange;
    /**
     * Fires whenever the user pans or zooms. In controlled mode this is
     * the only way to react to gestures; in uncontrolled mode it is
     * called *in addition to* the internal state update.
     */
    onViewRangeChange?: (range: TimelineRange) => void;
    /**
     * Smallest allowable view window (in ms). Caps how far a user can
     * zoom in. Defaults to `1000` (one second).
     */
    minViewRangeMs?: number;
    /**
     * Playhead timestamp — drawn as a vertical line across the track
     * and as a tick on the scrubber. When omitted, no playhead is shown.
     *
     * Combine with `onCurrentTimeChange` for video-editor-style scrubbing:
     * clicking or dragging anywhere on the track (or dragging the
     * playhead grip) moves the playhead to that timestamp.
     */
    currentTime?: TimeInput;
    /**
     * Uncontrolled seed for the playhead. Ignored when `currentTime` is
     * provided.
     */
    defaultCurrentTime?: TimeInput;
    /**
     * Fires when the user moves the playhead (track click, track drag,
     * or playhead-grip drag). Providing this enables interactive
     * scrubbing — without it, the playhead is a read-only marker.
     */
    onCurrentTimeChange?: (timestamp: number) => void;
    /** Fires when a marker is clicked. */
    onEventClick?: (event: TimelineEvent) => void;
    /**
     * Override the tick label format. Defaults to a locale-aware
     * `Intl.DateTimeFormat` that adapts to the visible range (date
     * granularity for multi-day spans, time of day for single-day,
     * seconds for narrow zooms).
     */
    formatTickLabel?: (date: Date, range: TimelineRange) => string;
    /**
     * Override the (optional) heading label rendered above the track.
     * Pass an empty node to hide it.
     */
    title?: React.ReactNode;
    /** Override the accessible labels. Merged with the defaults. */
    labels?: Partial<TimelineLabels>;
}

interface StatusTokens {
    text: string;
    bg: string;
    bgSoft: string;
    border: string;
}

const STATUS_TOKENS: Record<TimelineStatus, StatusTokens> = {
    default: {
        text: `text-foreground`,
        bg: `bg-foreground`,
        bgSoft: `bg-muted`,
        border: `border-border`
    },
    success: {
        text: `text-emerald-600 dark:text-emerald-400`,
        bg: `bg-emerald-500`,
        bgSoft: `bg-emerald-500/15`,
        border: `border-emerald-500/60`
    },
    warning: {
        text: `text-amber-600 dark:text-amber-400`,
        bg: `bg-amber-500`,
        bgSoft: `bg-amber-500/15`,
        border: `border-amber-500/60`
    },
    error: {
        text: `text-destructive`,
        bg: `bg-destructive`,
        bgSoft: `bg-destructive/15`,
        border: `border-destructive/60`
    },
    info: {
        text: `text-sky-600 dark:text-sky-400`,
        bg: `bg-sky-500`,
        bgSoft: `bg-sky-500/15`,
        border: `border-sky-500/60`
    }
};

const toMs = (value: TimeInput): number => {
    if (typeof value === `number`) return value;
    if (value instanceof Date) return value.getTime();
    const parsed = new Date(value).getTime();
    if (Number.isNaN(parsed)) {
        throw new Error(`Timeline: cannot parse timestamp "${String(value)}"`);
    }
    return parsed;
};

const clamp = (value: number, min: number, max: number): number =>
    Math.max(min, Math.min(max, value));

const clampRange = (
    range: TimelineRange,
    full: TimelineRange,
    minSpan: number
): TimelineRange => {
    const fullSpan = full.to - full.from;
    // A min span that exceeds the full window would force the range to
    // overshoot one of its boundaries; cap it so the window remains valid.
    const effectiveMinSpan = Math.min(minSpan, fullSpan);
    const span = Math.max(
        effectiveMinSpan,
        Math.min(range.to - range.from, fullSpan)
    );
    let from = range.from;
    let to = from + span;
    if (from < full.from) {
        from = full.from;
        to = from + span;
    }
    if (to > full.to) {
        to = full.to;
        from = to - span;
    }
    return { from, to };
};

// Nice tick intervals from a second up to a year — picked so a 4–10
// tick window always lands on a human-readable boundary instead of a
// fractional millisecond stride.
const TICK_INTERVALS_MS = [
    1_000,
    5_000,
    15_000,
    30_000,
    60_000,
    5 * 60_000,
    15 * 60_000,
    30 * 60_000,
    60 * 60_000,
    3 * 60 * 60_000,
    6 * 60 * 60_000,
    12 * 60 * 60_000,
    24 * 60 * 60_000,
    7 * 24 * 60 * 60_000,
    30 * 24 * 60 * 60_000,
    90 * 24 * 60 * 60_000,
    365 * 24 * 60 * 60_000
];

const pickTickInterval = (span: number, targetCount = 6): number => {
    const ideal = span / targetCount;
    let best = TICK_INTERVALS_MS[0];
    for (const candidate of TICK_INTERVALS_MS) {
        if (candidate <= ideal) best = candidate;
    }
    return best;
};

const defaultTickFormatter = (date: Date, range: TimelineRange): string => {
    const span = range.to - range.from;
    const day = 24 * 60 * 60_000;
    if (span >= 90 * day) {
        return date.toLocaleDateString(undefined, {
            month: `short`,
            year: `numeric`
        });
    }
    if (span >= 2 * day) {
        return date.toLocaleDateString(undefined, {
            month: `short`,
            day: `2-digit`
        });
    }
    if (span >= 2 * 60 * 60_000) {
        return date.toLocaleTimeString(undefined, {
            hour: `2-digit`,
            minute: `2-digit`
        });
    }
    if (span >= 2 * 60_000) {
        return date.toLocaleTimeString(undefined, {
            hour: `2-digit`,
            minute: `2-digit`,
            second: `2-digit`
        });
    }
    return date.toLocaleTimeString(undefined, {
        minute: `2-digit`,
        second: `2-digit`
    });
};

const useElementWidth = <T extends HTMLElement>(): [
    React.RefObject<T | null>,
    number
] => {
    const ref = React.useRef<T | null>(null);
    const [width, setWidth] = React.useState(0);
    React.useLayoutEffect(() => {
        const node = ref.current;
        if (!node) return;
        const measure = () => setWidth(node.getBoundingClientRect().width);
        measure();
        if (typeof ResizeObserver === `undefined`) return;
        const ro = new ResizeObserver(measure);
        ro.observe(node);
        return () => ro.disconnect();
    }, []);
    return [ref, width];
};

interface PointerDragOptions {
    onMove: (deltaX: number, ev: PointerEvent) => void;
    onEnd?: (ev: PointerEvent) => void;
    cursor?: string;
}

/**
 * Attaches window-scoped pointer listeners for a drag gesture and returns a
 * teardown function. The teardown is idempotent and is invoked on `pointerup`,
 * on `pointercancel` (a canceled touch/pen gesture — e.g. the browser taking
 * over for a scroll), and by the caller on unmount. Moves are filtered by the
 * originating `pointerId` so a second concurrent pointer can't drive this
 * gesture. Returns `undefined` when the gesture never starts (non-primary
 * button), so callers don't register a bogus cleanup.
 */
const startPointerDrag = (
    event: React.PointerEvent,
    options: PointerDragOptions
): (() => void) | undefined => {
    if (event.button !== 0) return undefined;
    event.preventDefault();
    event.stopPropagation();
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    if (options.cursor) document.body.style.cursor = options.cursor;
    document.body.style.userSelect = `none`;
    let finished = false;
    const teardown = (ev?: PointerEvent) => {
        if (finished) return;
        finished = true;
        window.removeEventListener(`pointermove`, onMove);
        window.removeEventListener(`pointerup`, onEnd);
        window.removeEventListener(`pointercancel`, onEnd);
        document.body.style.cursor = previousCursor;
        document.body.style.userSelect = previousUserSelect;
        if (ev) options.onEnd?.(ev);
    };
    const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        options.onMove(ev.clientX - startX, ev);
    };
    const onEnd = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        teardown(ev);
    };
    window.addEventListener(`pointermove`, onMove);
    window.addEventListener(`pointerup`, onEnd);
    window.addEventListener(`pointercancel`, onEnd);
    return () => teardown();
};

interface MarkerVisualProps {
    status: TimelineStatus;
    icon?: React.ReactNode;
}

const PointMarker: React.FC<MarkerVisualProps> = ({ status, icon }) => {
    const tokens = STATUS_TOKENS[status];
    if (icon) {
        return (
            <span
                className={cn(
                    `flex h-6 w-6 items-center justify-center rounded-full border-2 shadow-sm transition-transform group-hover:scale-110`,
                    tokens.border,
                    tokens.bgSoft,
                    tokens.text,
                    `[&_svg]:h-3 [&_svg]:w-3`
                )}
            >
                {icon}
            </span>
        );
    }
    return (
        <span
            className={cn(
                `flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 bg-background shadow-sm transition-transform group-hover:scale-125`,
                tokens.border
            )}
        >
            <span className={cn(`h-1.5 w-1.5 rounded-full`, tokens.bg)} />
        </span>
    );
};

/**
 * Premiere-Pro-style timeline. Renders a continuous horizontal time axis
 * with events plotted at their real timestamps, plus a resizable scrubber
 * underneath that lets the user pan (drag the thumb middle) and zoom
 * (drag the thumb edges).
 *
 * The full window is `[from, to]`. The visible window is the view range,
 * which can be controlled (`viewRange` + `onViewRangeChange`) or
 * uncontrolled (`defaultViewRange`, defaults to the full window).
 *
 * @example Basic — full window visible
 * ```tsx
 * <Timeline
 *     from={Date.UTC(2026, 0, 1)}
 *     to={Date.UTC(2026, 0, 2)}
 *     events={[
 *         { id: "a", timestamp: Date.UTC(2026, 0, 1, 9), title: "Build start" },
 *         { id: "b", timestamp: Date.UTC(2026, 0, 1, 10), title: "Deploy", status: "success" },
 *         { id: "c", timestamp: Date.UTC(2026, 0, 1, 14), title: "Rollout", status: "info" }
 *     ]}
 * />
 * ```
 *
 * @example Controlled zoom + range events
 * ```tsx
 * const [view, setView] = React.useState({ from: start, to: end });
 * <Timeline
 *     from={start}
 *     to={end}
 *     viewRange={view}
 *     onViewRangeChange={setView}
 *     events={[
 *         {
 *             id: "deploy",
 *             timestamp: start + 60_000,
 *             endTimestamp: start + 5 * 60_000,
 *             title: "Deployment",
 *             status: "success"
 *         }
 *     ]}
 * />
 * ```
 */
const Timeline = React.forwardRef<HTMLDivElement, TimelineProps>(
    (
        {
            from,
            to,
            events = [],
            viewRange,
            defaultViewRange,
            onViewRangeChange,
            minViewRangeMs = 1_000,
            currentTime,
            defaultCurrentTime,
            onCurrentTimeChange,
            onEventClick,
            formatTickLabel,
            title,
            labels,
            className,
            ...props
        },
        ref
    ) => {
        const fullRange = React.useMemo<TimelineRange>(
            () => ({ from: toMs(from), to: toMs(to) }),
            [from, to]
        );
        if (fullRange.to <= fullRange.from) {
            throw new Error(
                `Timeline: \`to\` must be strictly after \`from\` (got from=${fullRange.from}, to=${fullRange.to})`
            );
        }

        const mergedLabels = React.useMemo(
            () => ({ ...DEFAULT_LABELS, ...labels }),
            [labels]
        );

        const [uncontrolledRange, setUncontrolledRange] =
            React.useState<TimelineRange>(() =>
                clampRange(
                    defaultViewRange ?? fullRange,
                    fullRange,
                    minViewRangeMs
                )
            );

        // Re-clamp the uncontrolled range whenever the *full* window shrinks
        // or grows underneath us — otherwise a view range from the previous
        // full window can leak through and render outside the new bounds.
        // `minViewRangeMs` is tracked alongside the full range: raising the
        // minimum at runtime must widen an existing zoomed-in range to honour
        // the new floor, not wait for the next pan/zoom gesture.
        const lastFullRangeRef = React.useRef(fullRange);
        const lastMinViewRangeMsRef = React.useRef(minViewRangeMs);
        React.useEffect(() => {
            const fullChanged =
                lastFullRangeRef.current.from !== fullRange.from ||
                lastFullRangeRef.current.to !== fullRange.to;
            const minChanged =
                lastMinViewRangeMsRef.current !== minViewRangeMs;
            if (fullChanged || minChanged) {
                lastFullRangeRef.current = fullRange;
                lastMinViewRangeMsRef.current = minViewRangeMs;
                if (viewRange === undefined) {
                    setUncontrolledRange((prev) =>
                        clampRange(prev, fullRange, minViewRangeMs)
                    );
                }
            }
        }, [fullRange, minViewRangeMs, viewRange]);

        const activeRange = viewRange ?? uncontrolledRange;
        const isControlled = viewRange !== undefined;

        const commitRange = React.useCallback(
            (next: TimelineRange) => {
                const clamped = clampRange(next, fullRange, minViewRangeMs);
                if (!isControlled) setUncontrolledRange(clamped);
                onViewRangeChange?.(clamped);
            },
            [fullRange, isControlled, minViewRangeMs, onViewRangeChange]
        );

        const [trackRef, trackWidth] = useElementWidth<HTMLDivElement>();
        const [scrubberRef, scrubberWidth] = useElementWidth<HTMLDivElement>();

        const viewSpan = activeRange.to - activeRange.from;
        const fullSpan = fullRange.to - fullRange.from;
        const tickInterval = pickTickInterval(viewSpan);
        const firstTick =
            Math.ceil(activeRange.from / tickInterval) * tickInterval;
        const ticks: number[] = [];
        for (
            let t = firstTick;
            t <= activeRange.to && ticks.length < 24;
            t += tickInterval
        ) {
            ticks.push(t);
        }

        const formatter = formatTickLabel ?? defaultTickFormatter;

        const xForTime = React.useCallback(
            (timestamp: number, width: number, range: TimelineRange) => {
                if (range.to === range.from) return 0;
                return ((timestamp - range.from) / (range.to - range.from)) * width;
            },
            []
        );

        const [uncontrolledTime, setUncontrolledTime] = React.useState<
            number | null
        >(() =>
            defaultCurrentTime != null ? toMs(defaultCurrentTime) : null
        );
        const playhead =
            currentTime != null
                ? toMs(currentTime)
                : onCurrentTimeChange !== undefined || defaultCurrentTime != null
                  ? uncontrolledTime
                  : null;
        const isTimeControlled = currentTime !== undefined;
        const isInteractive = onCurrentTimeChange !== undefined;

        const commitTime = React.useCallback(
            (next: number) => {
                const clamped = clamp(next, fullRange.from, fullRange.to);
                if (!isTimeControlled) setUncontrolledTime(clamped);
                onCurrentTimeChange?.(clamped);
            },
            [fullRange.from, fullRange.to, isTimeControlled, onCurrentTimeChange]
        );

        const timeForClientX = (
            clientX: number,
            rect: DOMRect
        ): number => {
            const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
            return activeRange.from + ratio * (activeRange.to - activeRange.from);
        };

        // Tracks the teardown for the single in-flight pointer drag. Only one
        // drag runs at a time; a concurrent pointer-down is ignored so the
        // body-style save/restore in `startPointerDrag` can't interleave and
        // leave `user-select: none` stuck on the document.
        const activeDragCleanupRef = React.useRef<(() => void) | null>(null);

        const beginDrag = (
            event: React.PointerEvent,
            options: PointerDragOptions
        ) => {
            if (activeDragCleanupRef.current) return;
            const cleanup = startPointerDrag(event, {
                ...options,
                onEnd: (ev) => {
                    activeDragCleanupRef.current = null;
                    options.onEnd?.(ev);
                }
            });
            if (cleanup) activeDragCleanupRef.current = cleanup;
        };

        // Tear down any in-flight drag if the component unmounts mid-gesture —
        // otherwise the window listeners keep firing `commitRange`/`commitTime`
        // (setState + callbacks) on an unmounted tree and the body stays stuck
        // at `user-select: none`.
        React.useEffect(
            () => () => {
                activeDragCleanupRef.current?.();
                activeDragCleanupRef.current = null;
            },
            []
        );

        const handleTrackPointerDown = (
            event: React.PointerEvent<HTMLDivElement>
        ) => {
            if (event.button !== 0) return;
            if (!isInteractive) return;
            const trackEl = event.currentTarget;
            const rect = trackEl.getBoundingClientRect();
            // Move playhead to the click position immediately so the
            // gesture feels like a scrub from frame one.
            commitTime(timeForClientX(event.clientX, rect));
            beginDrag(event, {
                cursor: `ew-resize`,
                onMove: (_deltaX, ev) => {
                    commitTime(timeForClientX(ev.clientX, rect));
                }
            });
        };

        const handlePlayheadPointerDown = (
            event: React.PointerEvent<HTMLDivElement>
        ) => {
            if (event.button !== 0) return;
            if (!isInteractive) return;
            event.stopPropagation();
            const trackEl = trackRef.current;
            if (!trackEl) return;
            const rect = trackEl.getBoundingClientRect();
            beginDrag(event, {
                cursor: `ew-resize`,
                onMove: (_deltaX, ev) => {
                    commitTime(timeForClientX(ev.clientX, rect));
                }
            });
        };

        const handleScrubberThumbPointerDown = (
            event: React.PointerEvent<HTMLDivElement>
        ) => {
            const startRange = activeRange;
            const widthSnapshot = scrubberWidth;
            if (widthSnapshot <= 0) return;
            beginDrag(event, {
                cursor: `grabbing`,
                onMove: (deltaX) => {
                    const deltaMs = (deltaX * fullSpan) / widthSnapshot;
                    commitRange({
                        from: startRange.from + deltaMs,
                        to: startRange.to + deltaMs
                    });
                }
            });
        };

        const handleResizePointerDown = (
            side: `left` | `right`
        ) => (event: React.PointerEvent<HTMLDivElement>) => {
            const startRange = activeRange;
            const widthSnapshot = scrubberWidth;
            if (widthSnapshot <= 0) return;
            beginDrag(event, {
                cursor: `ew-resize`,
                onMove: (deltaX) => {
                    const deltaMs = (deltaX * fullSpan) / widthSnapshot;
                    if (side === `left`) {
                        const nextFrom = Math.min(
                            startRange.to - minViewRangeMs,
                            Math.max(fullRange.from, startRange.from + deltaMs)
                        );
                        commitRange({ from: nextFrom, to: startRange.to });
                    } else {
                        const nextTo = Math.max(
                            startRange.from + minViewRangeMs,
                            Math.min(fullRange.to, startRange.to + deltaMs)
                        );
                        commitRange({ from: startRange.from, to: nextTo });
                    }
                }
            });
        };

        const handleScrubberTrackClick = (
            event: React.PointerEvent<HTMLDivElement>
        ) => {
            // Clicking outside the thumb recenters the view on the click
            // position. We deliberately skip this when the user is mid-drag
            // (which is handled by the thumb / handle pointer-down).
            if (event.target !== event.currentTarget) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = (event.clientX - rect.left) / rect.width;
            const center = fullRange.from + ratio * fullSpan;
            commitRange({
                from: center - viewSpan / 2,
                to: center + viewSpan / 2
            });
        };

        // Keyboard equivalents for the pointer gestures. Every scrubber slider
        // and the playhead are focusable and driven with Arrow / Page / Home /
        // End so pan, zoom, and scrub work without a pointer (a11y rule 6).
        const stepFor = (fraction: number) =>
            Math.max(1, Math.round(viewSpan * fraction));

        const handlePanKeyDown = (
            event: React.KeyboardEvent<HTMLDivElement>
        ) => {
            const arrow = stepFor(ARROW_STEP_FRACTION);
            const page = stepFor(PAGE_STEP_FRACTION);
            let delta = 0;
            switch (event.key) {
                case `ArrowLeft`:
                case `ArrowDown`:
                    delta = -arrow;
                    break;
                case `ArrowRight`:
                case `ArrowUp`:
                    delta = arrow;
                    break;
                case `PageUp`:
                    delta = -page;
                    break;
                case `PageDown`:
                    delta = page;
                    break;
                case `Home`:
                    event.preventDefault();
                    commitRange({
                        from: fullRange.from,
                        to: fullRange.from + viewSpan
                    });
                    return;
                case `End`:
                    event.preventDefault();
                    commitRange({
                        from: fullRange.to - viewSpan,
                        to: fullRange.to
                    });
                    return;
                default:
                    return;
            }
            event.preventDefault();
            commitRange({
                from: activeRange.from + delta,
                to: activeRange.to + delta
            });
        };

        const handleResizeKeyDown = (side: `left` | `right`) => (
            event: React.KeyboardEvent<HTMLDivElement>
        ) => {
            const arrow = stepFor(ARROW_STEP_FRACTION);
            const page = stepFor(PAGE_STEP_FRACTION);
            let delta: number | null = null;
            switch (event.key) {
                case `ArrowLeft`:
                case `ArrowDown`:
                    delta = -arrow;
                    break;
                case `ArrowRight`:
                case `ArrowUp`:
                    delta = arrow;
                    break;
                case `PageDown`:
                    delta = -page;
                    break;
                case `PageUp`:
                    delta = page;
                    break;
                case `Home`:
                    event.preventDefault();
                    if (side === `left`) {
                        commitRange({
                            from: fullRange.from,
                            to: activeRange.to
                        });
                    } else {
                        commitRange({
                            from: activeRange.from,
                            to: activeRange.from + minViewRangeMs
                        });
                    }
                    return;
                case `End`:
                    event.preventDefault();
                    if (side === `left`) {
                        commitRange({
                            from: activeRange.to - minViewRangeMs,
                            to: activeRange.to
                        });
                    } else {
                        commitRange({
                            from: activeRange.from,
                            to: fullRange.to
                        });
                    }
                    return;
                default:
                    return;
            }
            event.preventDefault();
            if (side === `left`) {
                const nextFrom = Math.min(
                    activeRange.to - minViewRangeMs,
                    Math.max(fullRange.from, activeRange.from + delta)
                );
                commitRange({ from: nextFrom, to: activeRange.to });
            } else {
                const nextTo = Math.max(
                    activeRange.from + minViewRangeMs,
                    Math.min(fullRange.to, activeRange.to + delta)
                );
                commitRange({ from: activeRange.from, to: nextTo });
            }
        };

        const handlePlayheadKeyDown = (
            event: React.KeyboardEvent<HTMLDivElement>
        ) => {
            if (!isInteractive || playhead == null) return;
            const arrow = stepFor(ARROW_STEP_FRACTION);
            const page = stepFor(PAGE_STEP_FRACTION);
            let next: number | null = null;
            switch (event.key) {
                case `ArrowLeft`:
                case `ArrowDown`:
                    next = playhead - arrow;
                    break;
                case `ArrowRight`:
                case `ArrowUp`:
                    next = playhead + arrow;
                    break;
                case `PageUp`:
                    next = playhead + page;
                    break;
                case `PageDown`:
                    next = playhead - page;
                    break;
                case `Home`:
                    next = fullRange.from;
                    break;
                case `End`:
                    next = fullRange.to;
                    break;
                default:
                    return;
            }
            event.preventDefault();
            commitTime(next);
        };

        // Every event marker is a <button>; an icon-only / titleless marker
        // would otherwise expose no accessible name (its glyph is
        // aria-hidden). Derive a name from the title, then the description,
        // then the formatted timestamp so screen-reader users always hear
        // something meaningful.
        const eventAccessibleName = (event: TimelineEvent): string => {
            if (typeof event.title === `string` && event.title.length > 0) {
                return event.title;
            }
            if (
                typeof event.description === `string` &&
                event.description.length > 0
            ) {
                return event.description;
            }
            return formatAriaTime(toMs(event.timestamp));
        };

        // Native hover tooltip. Honours the documented `description` prop
        // (previously never rendered) by appending it to the title.
        const eventTooltip = (event: TimelineEvent): string | undefined => {
            const parts: string[] = [];
            if (typeof event.title === `string` && event.title.length > 0) {
                parts.push(event.title);
            }
            if (
                typeof event.description === `string` &&
                event.description.length > 0
            ) {
                parts.push(event.description);
            }
            return parts.length > 0 ? parts.join(` — `) : undefined;
        };

        // Rule-1 exemption (ui/ primitives): event markers stay raw
        // `<button>`s. They are data-plotted glyphs whose layout is fully
        // bespoke — an absolutely-positioned status-coloured range bar, and a
        // flex-column point marker stacking a label chip above a dot. The
        // ghost `Button` base recipe (`justify-center`, `gap-2`, `text-sm`,
        // `rounded-md`, `[&_svg]:size-4`) actively fights that layout, so
        // wrapping them would mean overriding nearly every base class. They
        // still carry the library's a11y contract by hand: `type="button"`,
        // an `aria-label`, and the same `focus-visible:ring-2 ring-ring`
        // treatment used across the timeline's dense chrome.
        const renderEvent = (event: TimelineEvent) => {
            const start = toMs(event.timestamp);
            const end = event.endTimestamp != null ? toMs(event.endTimestamp) : null;
            const status = event.status ?? `default`;
            const tokens = STATUS_TOKENS[status];

            if (end != null && end > start) {
                // Range event — render only if it intersects the view.
                if (end < activeRange.from || start > activeRange.to) return null;
                const visibleStart = Math.max(start, activeRange.from);
                const visibleEnd = Math.min(end, activeRange.to);
                const x = xForTime(visibleStart, trackWidth, activeRange);
                const width = Math.max(
                    2,
                    xForTime(visibleEnd, trackWidth, activeRange) - x
                );
                return (
                    <button
                        key={event.id}
                        type={`button`}
                        data-event-id={event.id}
                        data-status={status}
                        data-range={`true`}
                        onClick={() => onEventClick?.(event)}
                        aria-label={eventAccessibleName(event)}
                        title={eventTooltip(event)}
                        className={cn(
                            `group absolute top-1/2 flex h-6 -translate-y-1/2 items-center gap-1.5 overflow-hidden rounded-md border px-2 text-xs font-medium shadow-sm transition-shadow hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring`,
                            tokens.border,
                            tokens.bgSoft,
                            tokens.text
                        )}
                        style={{ left: x, width }}
                    >
                        {event.icon ? (
                            <span className={`[&_svg]:h-3 [&_svg]:w-3`}>
                                {event.icon}
                            </span>
                        ) : null}
                        <span className={`truncate`}>{event.title}</span>
                    </button>
                );
            }

            if (start < activeRange.from || start > activeRange.to) return null;
            const x = xForTime(start, trackWidth, activeRange);
            return (
                <button
                    key={event.id}
                    type={`button`}
                    data-event-id={event.id}
                    data-status={status}
                    onClick={() => onEventClick?.(event)}
                    aria-label={eventAccessibleName(event)}
                    title={eventTooltip(event)}
                    className={cn(
                        `group absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm`
                    )}
                    style={{ left: x }}
                >
                    {event.title ? (
                        <span
                            className={cn(
                                `pointer-events-none max-w-[10rem] truncate rounded-sm bg-background/90 px-1.5 py-0.5 text-[10px] font-medium leading-none shadow-sm ring-1 backdrop-blur`,
                                tokens.border,
                                tokens.text
                            )}
                        >
                            {event.title}
                        </span>
                    ) : null}
                    <PointMarker status={status} icon={event.icon} />
                </button>
            );
        };

        const renderScrubberMiniEvent = (event: TimelineEvent) => {
            const start = toMs(event.timestamp);
            const end = event.endTimestamp != null ? toMs(event.endTimestamp) : null;
            const status = event.status ?? `default`;
            const tokens = STATUS_TOKENS[status];
            const x = xForTime(start, scrubberWidth, fullRange);
            if (end != null && end > start) {
                const w = Math.max(
                    1,
                    xForTime(end, scrubberWidth, fullRange) - x
                );
                return (
                    <span
                        key={event.id}
                        aria-hidden
                        className={cn(
                            `absolute top-1/2 h-1 -translate-y-1/2 rounded-full`,
                            tokens.bg
                        )}
                        style={{ left: x, width: w }}
                    />
                );
            }
            return (
                <span
                    key={event.id}
                    aria-hidden
                    className={cn(
                        `absolute top-1/2 h-1.5 w-0.5 -translate-y-1/2 rounded-full`,
                        tokens.bg
                    )}
                    style={{ left: x }}
                />
            );
        };

        const thumbLeft =
            fullSpan > 0
                ? ((activeRange.from - fullRange.from) / fullSpan) * scrubberWidth
                : 0;
        const thumbWidth =
            fullSpan > 0
                ? Math.max(16, (viewSpan / fullSpan) * scrubberWidth)
                : scrubberWidth;

        const playheadX =
            playhead != null
                ? xForTime(playhead, trackWidth, activeRange)
                : null;
        const playheadVisible =
            playhead != null &&
            playhead >= activeRange.from &&
            playhead <= activeRange.to;

        const playheadScrubberX =
            playhead != null
                ? xForTime(playhead, scrubberWidth, fullRange)
                : null;

        const isZoomed = viewSpan < fullSpan;

        const resetZoom = () => commitRange(fullRange);

        // aria values for the three scrubber sliders. Every one pairs its raw
        // epoch-ms `aria-valuenow` with a human `aria-valuetext`.
        const panValueText = `${formatAriaTime(activeRange.from)} – ${formatAriaTime(
            activeRange.to
        )}`;

        const headingId = React.useId();

        return (
            <div
                ref={ref}
                // The track is inherently directional: time flows forward
                // along the +x axis, so the whole component renders in LTR
                // even when nested inside dir="rtl". Without this, flex
                // reverses the scrubber handles' order (left ↔ right) and
                // pointer-delta math inverts. Arabic / Hebrew text inside
                // `title` still flows correctly via Unicode bidi rules.
                dir={`ltr`}
                role={`group`}
                aria-roledescription={`timeline`}
                aria-labelledby={title ? headingId : undefined}
                className={cn(
                    `flex w-full flex-col gap-3 rounded-lg border border-border bg-card p-3 text-card-foreground shadow-sm`,
                    className
                )}
                {...props}
            >
                {/* Header row is ALWAYS rendered at a fixed height and the
                    Reset-zoom button toggles via visibility, not mount state.
                    Zooming is always possible (via the scrubber), so the
                    button's slot is reserved permanently — otherwise the row
                    would mount the instant `isZoomed` flips true mid-drag and
                    shove the track ~30px down under the user's pointer
                    (interaction states must never shift layout). */}
                <div
                    className={`flex h-5 shrink-0 items-center justify-between gap-2`}
                >
                    {title ? (
                        <div
                            id={headingId}
                            className={`truncate text-sm font-semibold text-foreground`}
                        >
                            {title}
                        </div>
                    ) : (
                        <span />
                    )}
                    <Button
                        type={`button`}
                        variant={`ghost`}
                        size={`sm`}
                        onClick={resetZoom}
                        aria-hidden={!isZoomed}
                        tabIndex={isZoomed ? 0 : -1}
                        // Overrides keep the ghost Button inside the fixed
                        // h-5 header slot (its `sm` default is h-8) and match
                        // the ring-2 focus treatment the rest of the dense
                        // timeline chrome uses.
                        className={cn(
                            `h-5 rounded-sm px-2 py-0.5 font-medium text-muted-foreground focus-visible:ring-2`,
                            isZoomed
                                ? `visible opacity-100`
                                : `pointer-events-none invisible opacity-0`
                        )}
                    >
                        {mergedLabels.resetZoom}
                    </Button>
                </div>

                {/* Tick row — labels at the very edges are anchored to the
                    track edge instead of being centred over the tick, so
                    "00:00" / "19:00" never clip past the container. The 1-px
                    tick mark itself stays centred on the actual x. */}
                <div
                    aria-hidden
                    className={`relative h-5 select-none border-b border-border/60 text-[10px] font-medium uppercase tracking-wide text-muted-foreground`}
                >
                    <div
                        className={`relative h-full`}
                        style={{ width: trackWidth || `100%` }}
                    >
                        {trackWidth > 0
                            ? ticks.map((t) => {
                                  const x = xForTime(t, trackWidth, activeRange);
                                  // Anchor labels by proximity to the edge.
                                  // The threshold is a rough half-width for
                                  // the longest expected label ("Sep 2026"
                                  // type strings at ~10px).
                                  const EDGE_THRESHOLD = 32;
                                  const labelTransform =
                                      x < EDGE_THRESHOLD
                                          ? `translateX(0)`
                                          : x > trackWidth - EDGE_THRESHOLD
                                            ? `translateX(-100%)`
                                            : `translateX(-50%)`;
                                  return (
                                      <div
                                          key={t}
                                          className={`absolute top-0 h-full`}
                                          style={{ left: x }}
                                      >
                                          <span
                                              className={`absolute top-0 whitespace-nowrap leading-none`}
                                              style={{ transform: labelTransform }}
                                          >
                                              {formatter(new Date(t), activeRange)}
                                          </span>
                                          <span
                                              className={`absolute bottom-0 left-0 h-1.5 w-px -translate-x-1/2 bg-border`}
                                          />
                                      </div>
                                  );
                              })
                            : null}
                    </div>
                </div>

                {/* Track */}
                <div
                    ref={trackRef}
                    data-slot={`track`}
                    role={`presentation`}
                    onPointerDown={handleTrackPointerDown}
                    className={cn(
                        // `touch-none`: on a touch device a scrub gesture must
                        // not be hijacked by the browser's scroll, which would
                        // fire `pointercancel` and abort the drag.
                        `relative h-20 touch-none select-none overflow-hidden rounded-md border border-border/60 bg-muted/30`,
                        isInteractive ? `cursor-ew-resize` : ``
                    )}
                >
                    {/* axis line */}
                    <span
                        aria-hidden
                        className={`absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 bg-border`}
                    />
                    {trackWidth > 0
                        ? ticks.map((t) => (
                              <span
                                  key={`grid-${t}`}
                                  aria-hidden
                                  className={`absolute top-0 h-full w-px bg-border/30`}
                                  style={{
                                      left: xForTime(t, trackWidth, activeRange)
                                  }}
                              />
                          ))
                        : null}
                    {trackWidth > 0
                        ? events.map((event) => renderEvent(event))
                        : null}
                    {playheadVisible && playheadX != null ? (
                        <div
                            data-slot={`playhead`}
                            className={cn(
                                `absolute top-0 h-full w-px bg-primary`,
                                !isInteractive && `pointer-events-none`
                            )}
                            style={{ left: playheadX }}
                        >
                            {/* grip — wider hit zone for pointer drag */}
                            <div
                                data-slot={`playhead-grip`}
                                role={isInteractive ? `slider` : undefined}
                                tabIndex={isInteractive ? 0 : undefined}
                                aria-label={
                                    isInteractive
                                        ? mergedLabels.playhead
                                        : undefined
                                }
                                // The value moves along the horizontal (time)
                                // axis, so the slider is horizontal — not
                                // vertical as the grip's visual line suggests.
                                aria-orientation={
                                    isInteractive ? `horizontal` : undefined
                                }
                                aria-valuemin={
                                    isInteractive ? fullRange.from : undefined
                                }
                                aria-valuemax={
                                    isInteractive ? fullRange.to : undefined
                                }
                                aria-valuenow={
                                    isInteractive
                                        ? Math.round(playhead ?? 0)
                                        : undefined
                                }
                                aria-valuetext={
                                    isInteractive && playhead != null
                                        ? formatAriaTime(playhead)
                                        : undefined
                                }
                                onPointerDown={
                                    isInteractive
                                        ? handlePlayheadPointerDown
                                        : undefined
                                }
                                onKeyDown={
                                    isInteractive
                                        ? handlePlayheadKeyDown
                                        : undefined
                                }
                                className={cn(
                                    `absolute left-1/2 top-0 flex h-full -translate-x-1/2 flex-col items-center rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring`,
                                    isInteractive
                                        ? `cursor-ew-resize`
                                        : `pointer-events-none`
                                )}
                            >
                                <span
                                    aria-hidden
                                    data-slot={`playhead-chip`}
                                    // Sits flush with the track top (no upward
                                    // translate): the track is `overflow-hidden`,
                                    // so a translated chip would have its top
                                    // clipped into a flat-topped stub.
                                    className={`relative h-3 w-3 rounded-sm bg-primary shadow ring-2 ring-background`}
                                />
                                {/*
                                    Widened, transparent pointer hit zone so the
                                    ~12px chip is grabbable by touch. It must NOT
                                    be `pointer-events-none`: a pointerdown here
                                    bubbles up to the grip's `onPointerDown`
                                    (which maps `clientX` → time, so the exact
                                    landing offset is irrelevant). Only rendered
                                    when interactive, matching the grip handlers.
                                */}
                                {isInteractive ? (
                                    <span
                                        aria-hidden
                                        className={`absolute inset-y-0 -left-4 w-8`}
                                    />
                                ) : null}
                            </div>
                        </div>
                    ) : null}
                </div>

                {/*
                    Scrubber — styled to match the shadcn ScrollArea
                    scrollbar (see `lib/components/ui/scroll-area.tsx`):
                    a thin transparent rail with a `bg-border` rounded-full
                    thumb. The Timeline keeps two extras that a plain
                    scrollbar doesn't need: resize handles flush with the
                    thumb edges (slightly darker, so they read as grippable
                    on hover) and tiny event ticks in the rail that hint
                    where the data lives even when fully zoomed out.
                */}
                {/* A11y rule-6 exemption (44px touch target): the scrubber is
                    a deliberately scrollbar-thin desktop editor affordance
                    modelled on the shadcn ScrollArea scrollbar — a 44px-tall
                    rail would dwarf the track it summarises. The resize handles
                    carry widened invisible hit zones (see below) and every
                    scrubber slider (pan / left-zoom / right-zoom) is fully
                    keyboard-operable, so no user is gated on the pointer target
                    size. */}
                <div
                    className={`group/scrubber relative flex h-2.5 w-full touch-none select-none items-center`}
                >
                    {/* The rail is a `group` of three real sliders (pan / left
                        zoom / right zoom). Modelling it as a single `slider`
                        with `separator` children was invalid: a slider's
                        children are presentational, so assistive tech pruned
                        the handles' roles and names entirely. */}
                    <div
                        ref={scrubberRef}
                        data-slot={`scrubber`}
                        role={`group`}
                        aria-label={mergedLabels.scrubber}
                        onPointerDown={handleScrubberTrackClick}
                        className={`relative h-full w-full cursor-pointer rounded-full bg-muted`}
                    >
                        {/* mini event markers — kept subtle so they don't
                             compete with the thumb visually */}
                        {scrubberWidth > 0
                            ? events.map((event) =>
                                  renderScrubberMiniEvent(event)
                              )
                            : null}
                        {playheadScrubberX != null ? (
                            <span
                                aria-hidden
                                className={`pointer-events-none absolute top-0 h-full w-px bg-primary/70`}
                                style={{ left: playheadScrubberX }}
                            />
                        ) : null}

                        {/* thumb — single token family across body + handles
                             so light/dark themes stay coherent. Opacity
                             ramps: track 100 (bg-muted) → thumb body 60→80
                             → handles 70→90, giving the handles a small
                             constant contrast lead over the body in both
                             rest and hover states. */}
                        <div
                            data-slot={`thumb`}
                            role={`presentation`}
                            onPointerDown={handleScrubberThumbPointerDown}
                            className={`absolute inset-y-0 flex cursor-grab items-stretch rounded-full bg-muted-foreground/60 transition-colors hover:bg-muted-foreground/80 active:cursor-grabbing`}
                            style={{ left: thumbLeft, width: thumbWidth }}
                        >
                            <div
                                data-slot={`handle-left`}
                                role={`slider`}
                                tabIndex={0}
                                aria-label={mergedLabels.leftHandle}
                                aria-valuemin={fullRange.from}
                                aria-valuemax={activeRange.to - minViewRangeMs}
                                aria-valuenow={Math.round(activeRange.from)}
                                aria-valuetext={formatAriaTime(activeRange.from)}
                                onPointerDown={handleResizePointerDown(`left`)}
                                onKeyDown={handleResizeKeyDown(`left`)}
                                className={`relative w-1.5 shrink-0 cursor-ew-resize rounded-l-full bg-muted-foreground/70 transition-colors hover:bg-muted-foreground/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                            >
                                {/* Invisible hit zone, widened + heightened
                                    past the scrollbar-thin visible rail so the
                                    grab target is ~20×32px (the -11px vertical
                                    inset stays inside the 12px gap above/below
                                    the rail, so it never overlaps the track). */}
                                <span
                                    aria-hidden
                                    className={`pointer-events-auto absolute inset-y-[-11px] -left-2 w-5`}
                                />
                            </div>
                            <div
                                data-slot={`thumb-body`}
                                role={`slider`}
                                tabIndex={0}
                                aria-label={mergedLabels.pan}
                                aria-valuemin={Math.round(
                                    fullRange.from + viewSpan / 2
                                )}
                                aria-valuemax={Math.round(
                                    fullRange.to - viewSpan / 2
                                )}
                                aria-valuenow={Math.round(
                                    (activeRange.from + activeRange.to) / 2
                                )}
                                aria-valuetext={panValueText}
                                onKeyDown={handlePanKeyDown}
                                className={`h-full flex-1 rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                            />
                            <div
                                data-slot={`handle-right`}
                                role={`slider`}
                                tabIndex={0}
                                aria-label={mergedLabels.rightHandle}
                                aria-valuemin={activeRange.from + minViewRangeMs}
                                aria-valuemax={fullRange.to}
                                aria-valuenow={Math.round(activeRange.to)}
                                aria-valuetext={formatAriaTime(activeRange.to)}
                                onPointerDown={handleResizePointerDown(`right`)}
                                onKeyDown={handleResizeKeyDown(`right`)}
                                className={`relative w-1.5 shrink-0 cursor-ew-resize rounded-r-full bg-muted-foreground/70 transition-colors hover:bg-muted-foreground/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                            >
                                <span
                                    aria-hidden
                                    className={`pointer-events-auto absolute inset-y-[-11px] -right-2 w-5`}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        );
    }
);
Timeline.displayName = `Timeline`;

export {
    Timeline,
    type TimelineEvent,
    type TimelineLabels,
    type TimelineProps,
    type TimelineRange,
    type TimelineStatus
};
