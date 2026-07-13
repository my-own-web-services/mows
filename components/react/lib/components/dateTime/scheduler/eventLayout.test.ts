import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { assignColumns, layoutDayEvents, offsetToMinutes } from "./eventLayout";
import type { ScheduleItem } from "./types";

const DAY = new Date(2025, 5, 10);
const at = (h: number, m = 0) => new Date(2025, 5, 10, h, m);
const ev = (id: string, start: Date, end: Date, extra: Partial<ScheduleItem> = {}): ScheduleItem => ({
    id,
    title: id,
    start,
    end,
    ...extra
});

describe(`assignColumns`, () => {
    it(`places non-overlapping events all in column 0`, () => {
        const out = assignColumns([ev(`a`, at(9), at(10)), ev(`b`, at(11), at(12))]);
        expect(out.every((p) => p.col === 0 && p.cols === 1)).toBe(true);
    });

    it(`splits two overlapping events into two columns`, () => {
        const out = assignColumns([ev(`a`, at(9), at(11)), ev(`b`, at(10), at(12))]);
        const byId = Object.fromEntries(out.map((p) => [p.event.id, p]));
        expect(byId.a!.cols).toBe(2);
        expect(byId.b!.cols).toBe(2);
        expect(new Set([byId.a!.col, byId.b!.col])).toEqual(new Set([0, 1]));
    });

    it(`uses three columns for a triple overlap`, () => {
        const out = assignColumns([
            ev(`a`, at(9), at(12)),
            ev(`b`, at(9, 30), at(11)),
            ev(`c`, at(10), at(11, 30))
        ]);
        expect(Math.max(...out.map((p) => p.cols))).toBe(3);
    });

    it(`reuses a freed column for a later non-overlapping event in the same cluster`, () => {
        // a(9-10) and c(10-11) don't overlap (end <= start) so c reuses a's column;
        // b(9:30-11) overlaps both, forcing a second column.
        const out = assignColumns([
            ev(`a`, at(9), at(10)),
            ev(`b`, at(9, 30), at(11)),
            ev(`c`, at(10), at(11))
        ]);
        const byId = Object.fromEntries(out.map((p) => [p.event.id, p]));
        expect(byId.a!.col).toBe(0);
        expect(byId.c!.col).toBe(0); // reused
        expect(byId.b!.col).toBe(1);
        expect(byId.a!.cols).toBe(2);
    });
});

describe(`layoutDayEvents`, () => {
    it(`computes topPct/heightPct from the day window`, () => {
        const [p] = layoutDayEvents([ev(`a`, at(10), at(11))], DAY, 0, 24);
        expect(p!.topPct).toBeCloseTo((10 / 24) * 100, 4);
        expect(p!.heightPct).toBeCloseTo((1 / 24) * 100, 4);
        expect(p!.clippedStart).toBe(false);
        expect(p!.clippedEnd).toBe(false);
    });

    it(`flags and clamps events that start before / end after the window`, () => {
        const [p] = layoutDayEvents([ev(`a`, at(8), at(10))], DAY, 9, 18);
        expect(p!.clippedStart).toBe(true);
        expect(p!.topPct).toBe(0); // clamped to the window start
        const [q] = layoutDayEvents([ev(`b`, at(17), at(20))], DAY, 9, 18);
        expect(q!.clippedEnd).toBe(true);
    });

    it(`excludes all-day events (handled by the all-day row)`, () => {
        const out = layoutDayEvents(
            [ev(`allday`, at(0), at(24), { allDay: true }), ev(`timed`, at(10), at(11))],
            DAY,
            0,
            24
        );
        expect(out.map((p) => p.event.id)).toEqual([`timed`]);
    });

    it(`returns nothing for a zero-width window`, () => {
        expect(layoutDayEvents([ev(`a`, at(10), at(11))], DAY, 12, 12)).toEqual([]);
    });
});

// Vertical geometry must follow the wall clock so events align with the
// equal-height hour ruler even on a DST-transition day. 2026-03-29 in
// Europe/Berlin is a 23h day (clocks jump 02:00 -> 03:00): a fixed-ms layout
// would render a 10:00 event at the ms ratio 9/23 (~39%) — the 09:00 row —
// instead of its wall-clock position 600/1440 (~41.7%).
describe(`layoutDayEvents across a DST spring-forward day (Europe/Berlin)`, () => {
    const origTZ = process.env.TZ;
    beforeAll(() => {
        process.env.TZ = `Europe/Berlin`;
    });
    afterAll(() => {
        process.env.TZ = origTZ;
    });

    it(`positions a 10:00 event on the wall-clock 10:00 row, not the ms-ratio row`, () => {
        const day = new Date(2026, 2, 29);
        const p = layoutDayEvents(
            [ev(`x`, new Date(2026, 2, 29, 10, 0), new Date(2026, 2, 29, 11, 0))],
            day,
            0,
            24
        )[0];
        expect(p!.topPct).toBeCloseTo((600 / 1440) * 100, 4);
        expect(p!.heightPct).toBeCloseTo((60 / 1440) * 100, 4);
        // Guard against a regression to fixed-ms math (which would give ~39.1%).
        expect(p!.topPct).not.toBeCloseTo((9 / 23) * 100, 1);
    });
});

describe(`offsetToMinutes`, () => {
    it(`snaps to the nearest slot`, () => {
        // total = (18-8)*60 = 600 min; ratio 37/600 ≈ 37 min → snaps to 30.
        expect(offsetToMinutes(37 / 600, 8, 18, 30)).toBe(30);
        expect(offsetToMinutes(0.5, 8, 18, 30)).toBe(300);
    });

    it(`clamps below 0 and above the total`, () => {
        expect(offsetToMinutes(-1, 8, 18, 30)).toBe(0);
        expect(offsetToMinutes(2, 8, 18, 30)).toBe(600);
    });
});
