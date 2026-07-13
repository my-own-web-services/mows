import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { computeMove, snapMinutes } from "./dragMath";

describe(`dragMath`, () => {
    it(`snaps minutes to the slot`, () => {
        expect(snapMinutes(67, 30)).toBe(60);
        expect(snapMinutes(75, 15)).toBe(75);
        expect(snapMinutes(82, 30)).toBe(90);
    });

    it(`preserves duration and snaps the new start to the slot`, () => {
        const item = { start: new Date(2026, 5, 16, 9, 0), end: new Date(2026, 5, 16, 10, 0) };
        // Dropped on the 18th, pointer at 14:07, grabbed at the item start.
        const move = computeMove(item, new Date(2026, 5, 18), 14 * 60 + 7, 0, 30, 0, 24);
        expect(move.start).toEqual(new Date(2026, 5, 18, 14, 0));
        expect(move.end).toEqual(new Date(2026, 5, 18, 15, 0));
    });

    it(`keeps the grab offset so the block doesn't jump under the cursor`, () => {
        const item = { start: new Date(2026, 5, 16, 9, 0), end: new Date(2026, 5, 16, 10, 0) };
        // Grabbed 30 min into the item; pointer now at 14:30 → start at 14:00.
        const move = computeMove(item, new Date(2026, 5, 16), 14 * 60 + 30, 30, 30, 0, 24);
        expect(move.start.getHours()).toBe(14);
        expect(move.start.getMinutes()).toBe(0);
    });

    it(`clamps inside the [minHour, maxHour) window`, () => {
        const item = { start: new Date(2026, 5, 16, 9, 0), end: new Date(2026, 5, 16, 10, 0) };
        const late = computeMove(item, new Date(2026, 5, 16), 23 * 60 + 45, 0, 30, 0, 24);
        expect(late.start.getHours()).toBe(23); // a 1h item can't start at 23:30
        const early = computeMove(item, new Date(2026, 5, 16), -120, 0, 30, 8, 20);
        expect(early.start.getHours()).toBe(8); // can't start before minHour
    });

    // Dropping at a wall-clock time on a DST-transition day must land on that
    // wall-clock time. A `startOfDay + ms` construction would be off by the
    // DST offset (10:00 would become 09:00) on the 23h spring-forward day.
    describe(`across a DST spring-forward day (Europe/Berlin)`, () => {
        const origTZ = process.env.TZ;
        beforeAll(() => {
            process.env.TZ = `Europe/Berlin`;
        });
        afterAll(() => {
            process.env.TZ = origTZ;
        });

        it(`lands on the intended wall-clock time`, () => {
            const item = { start: new Date(2026, 2, 28, 9, 0), end: new Date(2026, 2, 28, 10, 0) };
            // 2026-03-29 is the 23h day; drop at wall-clock 10:00.
            const move = computeMove(item, new Date(2026, 2, 29), 10 * 60, 0, 30, 0, 24);
            expect(move.start.getHours()).toBe(10);
            expect(move.start.getMinutes()).toBe(0);
            expect(move.start.getDate()).toBe(29);
            expect(move.end.getTime() - move.start.getTime()).toBe(60 * 60_000);
        });
    });
});
