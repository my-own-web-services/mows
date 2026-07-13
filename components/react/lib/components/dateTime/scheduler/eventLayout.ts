/**
 * Pure geometry for the time-grid (week / day) views: pack overlapping
 * events into side-by-side columns and turn start/end times into
 * percentage offsets within the visible day window. Kept separate from
 * React so the packing is unit-testable in isolation.
 */

import { addDays, startOfDay } from "date-fns";

import type { ScheduleItem } from "./types";
import { byStartThenLength } from "./calendarMath";

/**
 * Wall-clock `Date` on `day` at `hour` (0–24). Built from the local
 * calendar components so the result is DST-aware: on a spring-forward day
 * `atHour(day, 10)` is the instant the wall clock reads 10:00 even though
 * only 9 real hours elapsed since midnight. `hour === 24` yields the next
 * midnight. The minute overflow (`hour * 60`) is normalised by the Date
 * constructor on the wall clock, not on fixed milliseconds.
 */
const atHour = (day: Date, hour: number): Date =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, hour * 60);

/**
 * Wall-clock minutes-of-day (0–1440) for an instant, relative to `day`.
 * Instants at/before this day's midnight clamp to 0, and instants at/after
 * the next midnight clamp to 1440, so a multi-day item fills the column
 * top-to-bottom. Positions derive from wall-clock components rather than
 * `getTime()` deltas so an event renders on the row whose ruler label
 * matches its wall-clock time, even across a DST transition.
 */
const wallMinuteOfDay = (t: Date, dayStart: Date, nextDayStart: Date): number => {
    if (t.getTime() <= dayStart.getTime()) {
        return 0;
    }
    if (t.getTime() >= nextDayStart.getTime()) {
        return 24 * 60;
    }
    return t.getHours() * 60 + t.getMinutes();
};

/** An event placed in the time grid, sized in percentages of the column. */
export interface PositionedEvent {
    event: ScheduleItem;
    /** Distance from the top of the day window, 0–100. */
    topPct: number;
    /** Height as a share of the day window, 0–100 (clamped to a floor in the view). */
    heightPct: number;
    /** Horizontal offset within the day column, 0–100. */
    leftPct: number;
    /** Width within the day column, 0–100. */
    widthPct: number;
    /** True when the event is clipped because it starts before / ends after the window. */
    clippedStart: boolean;
    clippedEnd: boolean;
}

/** Greedily pack a set of overlapping events into the fewest columns. */
export const assignColumns = (
    events: ScheduleItem[]
): Array<{ event: ScheduleItem; col: number; cols: number }> => {
    const sorted = [...events].sort(byStartThenLength);
    const out: Array<{ event: ScheduleItem; col: number; cols: number }> = [];

    let cluster: ScheduleItem[] = [];
    let clusterEnd = Number.NEGATIVE_INFINITY;

    const flush = () => {
        if (cluster.length === 0) {
            return;
        }
        const colEnds: number[] = [];
        const placed: Array<{ event: ScheduleItem; col: number }> = [];
        for (const e of cluster) {
            let col = colEnds.findIndex((end) => end <= e.start.getTime());
            if (col === -1) {
                col = colEnds.length;
                colEnds.push(0);
            }
            colEnds[col] = e.end.getTime();
            placed.push({ event: e, col });
        }
        const cols = colEnds.length;
        for (const p of placed) {
            out.push({ event: p.event, col: p.col, cols });
        }
    };

    for (const e of sorted) {
        if (cluster.length > 0 && e.start.getTime() >= clusterEnd) {
            flush();
            cluster = [];
            clusterEnd = Number.NEGATIVE_INFINITY;
        }
        cluster.push(e);
        clusterEnd = Math.max(clusterEnd, e.end.getTime());
    }
    flush();
    return out;
};

/**
 * Lay out the timed events of a single day inside the `[minHour, maxHour)`
 * window. All-day events are handled separately by the view (the all-day
 * row), so callers pass only timed events here.
 */
export const layoutDayEvents = (
    events: ScheduleItem[],
    day: Date,
    minHour: number,
    maxHour: number
): PositionedEvent[] => {
    const base = startOfDay(day);
    const nextMidnight = addDays(base, 1);
    // DST-aware window bounds: the instants the wall clock reads minHour /
    // maxHour on this day (used only for the visibility filter).
    const windowStart = atHour(base, minHour).getTime();
    const windowEnd = atHour(base, maxHour).getTime();
    // Vertical geometry is done in wall-clock minutes so events align with the
    // equal-height hour ruler regardless of a 23h / 25h DST day.
    const windowStartMin = minHour * 60;
    const windowEndMin = maxHour * 60;
    const windowMin = windowEndMin - windowStartMin;
    if (windowMin <= 0) {
        return [];
    }

    const visible = events.filter(
        (e) =>
            !e.allDay &&
            e.start.getTime() < Math.min(windowEnd, nextMidnight.getTime()) &&
            e.end.getTime() > windowStart
    );

    const cols = new Map<string, { col: number; cols: number }>();
    for (const placed of assignColumns(visible)) {
        cols.set(placed.event.id, { col: placed.col, cols: placed.cols });
    }

    const GAP = 1; // % gutter between concurrent columns
    return visible.map((event) => {
        const rawStartMin = wallMinuteOfDay(event.start, base, nextMidnight);
        const rawEndMin = wallMinuteOfDay(event.end, base, nextMidnight);
        const clampedStartMin = Math.max(rawStartMin, windowStartMin);
        const clampedEndMin = Math.min(rawEndMin, windowEndMin);
        const topPct = ((clampedStartMin - windowStartMin) / windowMin) * 100;
        const heightPct = ((clampedEndMin - clampedStartMin) / windowMin) * 100;
        const { col, cols: colCount } = cols.get(event.id) ?? { col: 0, cols: 1 };
        const colWidth = 100 / colCount;
        return {
            event,
            topPct,
            heightPct,
            leftPct: col * colWidth + (col === 0 ? 0 : GAP / 2),
            widthPct: colWidth - GAP,
            clippedStart: rawStartMin < windowStartMin,
            clippedEnd: rawEndMin > windowEndMin
        };
    });
};

/** Minutes from `minHour` for a y-position, used to map a click to a slot time. */
export const offsetToMinutes = (
    ratio: number,
    minHour: number,
    maxHour: number,
    snapMinutes: number
): number => {
    const total = (maxHour - minHour) * 60;
    const raw = Math.max(0, Math.min(total, ratio * total));
    return Math.round(raw / snapMinutes) * snapMinutes;
};
