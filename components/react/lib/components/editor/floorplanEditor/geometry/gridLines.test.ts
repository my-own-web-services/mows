import { describe, expect, it } from "vitest";

import { computeGridLines } from "./gridLines";
import type { Viewport, WorkspaceBounds } from "./transform";

const workspace: WorkspaceBounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };

describe(`computeGridLines`, () => {
    it(`clips the lines to workspace ∩ viewport`, () => {
        // Viewport reaches past the workspace on the min side; only 0..15 survives.
        const vp: Viewport = { x: -5, y: -5, w: 20, h: 20 };
        const grid = computeGridLines(vp, workspace, 20, 1, 5);
        expect(grid.extent).toEqual({ minX: 0, minY: 0, maxX: 15, maxY: 15 });
        expect(grid.major.xs).toEqual([0, 5, 10, 15]);
        expect(grid.major.ys).toEqual([0, 5, 10, 15]);
    });

    it(`returns an empty result with null extent when disjoint from the workspace`, () => {
        const vp: Viewport = { x: 200, y: 200, w: 10, h: 10 };
        const grid = computeGridLines(vp, workspace, 20, 1, 5);
        expect(grid.extent).toBeNull();
        expect(grid.major.xs).toEqual([]);
        expect(grid.major.ys).toEqual([]);
        expect(grid.minor.xs).toEqual([]);
        expect(grid.minor.ys).toEqual([]);
    });

    it(`places major lines on whole multiples and excludes them from the minor set`, () => {
        const vp: Viewport = { x: 0, y: 0, w: 20, h: 20 };
        const grid = computeGridLines(vp, workspace, 20, 1, 5);
        expect(grid.major.xs).toEqual([0, 5, 10, 15, 20]);
        for (const x of grid.major.xs) expect(x % 5).toBe(0);
        // Minor lines fill the gaps but never coincide with a major line.
        expect(grid.minor.xs).toContain(1);
        expect(grid.minor.xs).toContain(4);
        for (const major of [0, 5, 10, 15, 20]) expect(grid.minor.xs).not.toContain(major);
    });

    it(`suppresses minor lines when their on-screen spacing drops below the threshold`, () => {
        const vp: Viewport = { x: 0, y: 0, w: 20, h: 20 };
        // minorStep 1 m: 5 px/m → 5 < 8 → hidden; 10 px/m → 10 ≥ 8 → shown.
        const dense = computeGridLines(vp, workspace, 5, 1, 5);
        expect(dense.minor.xs).toEqual([]);
        expect(dense.minor.ys).toEqual([]);
        const readable = computeGridLines(vp, workspace, 10, 1, 5);
        expect(readable.minor.xs.length).toBeGreaterThan(0);
    });

    it(`caps the number of lines per axis for a pathological span`, () => {
        const vp: Viewport = { x: 0, y: 0, w: 100, h: 100 };
        // majorStep 0.1 over 0..100 would be > 1000 lines without the safety cap.
        const grid = computeGridLines(vp, workspace, 100, 0.1, 0.1);
        expect(grid.major.xs.length).toBe(400);
        expect(grid.major.ys.length).toBe(400);
        expect(grid.minor.xs.length).toBeLessThanOrEqual(400);
        expect(grid.minor.ys.length).toBeLessThanOrEqual(400);
    });
});
