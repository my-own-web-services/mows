import { describe, expect, it } from "vitest";

import type { Vec2 } from "../types";
import {
    clampViewport,
    clientPointToWorld,
    fitViewport,
    pxToWorld,
    worldToClient,
    zoomAtPoint,
    type ClientRect,
    type Viewport,
    type WorkspaceBounds
} from "./transform";

// Relative screen position of a world point inside a viewport (0..1 when on-screen).
const relX = (vp: Viewport, p: Vec2): number => (p[0] - vp.x) / vp.w;
const relY = (vp: Viewport, p: Vec2): number => (p[1] - vp.y) / vp.h;

describe(`clientPointToWorld / worldToClient`, () => {
    // Offset rect (not anchored at 0,0) so a wrong left/top would surface.
    const rect: ClientRect = { left: 50, top: 30, width: 800, height: 600 };
    const viewport: Viewport = { x: 10, y: 20, w: 40, h: 30 };

    it(`round-trips client → world → client for an offset rect`, () => {
        const world = clientPointToWorld(rect, viewport, 123, 456);
        expect(world[0]).toBeCloseTo(13.65, 9);
        expect(world[1]).toBeCloseTo(41.3, 9);
        const back = worldToClient(rect, viewport, world);
        expect(back[0]).toBeCloseTo(123, 9);
        expect(back[1]).toBeCloseTo(456, 9);
    });

    it(`round-trips world → client → world`, () => {
        const world: Vec2 = [27.3, 35.1];
        const client = worldToClient(rect, viewport, world);
        const back = clientPointToWorld(rect, viewport, client[0], client[1]);
        expect(back[0]).toBeCloseTo(world[0], 9);
        expect(back[1]).toBeCloseTo(world[1], 9);
    });

    it(`clientPointToWorld falls back to the viewport origin for a degenerate rect`, () => {
        expect(
            clientPointToWorld({ left: 0, top: 0, width: 0, height: 600 }, viewport, 5, 5)
        ).toEqual([10, 20]);
        expect(
            clientPointToWorld({ left: 0, top: 0, width: 800, height: 0 }, viewport, 5, 5)
        ).toEqual([10, 20]);
    });

    it(`worldToClient falls back to the rect origin for a degenerate viewport`, () => {
        expect(worldToClient(rect, { x: 0, y: 0, w: 0, h: 30 }, [5, 5])).toEqual([50, 30]);
        expect(worldToClient(rect, { x: 0, y: 0, w: 40, h: 0 }, [5, 5])).toEqual([50, 30]);
    });
});

describe(`pxToWorld`, () => {
    it(`divides px by a positive scale`, () => {
        expect(pxToWorld(10, 5)).toBe(2);
    });

    it(`returns 0 for a non-positive scale`, () => {
        expect(pxToWorld(10, 0)).toBe(0);
    });
});

describe(`zoomAtPoint`, () => {
    const viewport: Viewport = { x: 0, y: 0, w: 100, h: 80 };
    const cursor: Vec2 = [30, 20];
    const limits = { minSpan: 0.5, maxSpan: 400 };

    it(`keeps the cursor's world point stationary on screen`, () => {
        const before: Vec2 = [relX(viewport, cursor), relY(viewport, cursor)];
        const zoomed = zoomAtPoint(viewport, cursor, 2, limits);
        expect(relX(zoomed, cursor)).toBeCloseTo(before[0], 9);
        expect(relY(zoomed, cursor)).toBeCloseTo(before[1], 9);
    });

    it(`grows the width when factor > 1`, () => {
        const zoomed = zoomAtPoint(viewport, cursor, 2, limits);
        expect(zoomed.w).toBe(200);
    });

    it(`preserves the aspect ratio h/w`, () => {
        const zoomed = zoomAtPoint(viewport, cursor, 2, limits);
        expect(zoomed.h / zoomed.w).toBeCloseTo(viewport.h / viewport.w, 9);
    });

    it(`clamps to maxSpan while keeping the cursor invariant`, () => {
        const before = relX(viewport, cursor);
        const zoomed = zoomAtPoint(viewport, cursor, 10, limits);
        expect(zoomed.w).toBe(400);
        expect(relX(zoomed, cursor)).toBeCloseTo(before, 9);
        expect(zoomed.h / zoomed.w).toBeCloseTo(viewport.h / viewport.w, 9);
    });

    it(`clamps to minSpan while keeping the cursor invariant`, () => {
        const before = relY(viewport, cursor);
        const zoomed = zoomAtPoint(viewport, cursor, 0.001, limits);
        expect(zoomed.w).toBe(0.5);
        expect(relY(zoomed, cursor)).toBeCloseTo(before, 9);
    });
});

describe(`clampViewport`, () => {
    const workspace: WorkspaceBounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };

    const centre = (vp: Viewport): Vec2 => [vp.x + vp.w / 2, vp.y + vp.h / 2];

    it(`clamps the centre in on the left`, () => {
        const clamped = clampViewport({ x: -60, y: 40, w: 20, h: 20 }, workspace);
        expect(centre(clamped)[0]).toBe(0);
    });

    it(`clamps the centre in on the right`, () => {
        const clamped = clampViewport({ x: 150, y: 40, w: 20, h: 20 }, workspace);
        expect(centre(clamped)[0]).toBe(100);
    });

    it(`clamps the centre in on the top`, () => {
        const clamped = clampViewport({ x: 40, y: -60, w: 20, h: 20 }, workspace);
        expect(centre(clamped)[1]).toBe(0);
    });

    it(`clamps the centre in on the bottom`, () => {
        const clamped = clampViewport({ x: 40, y: 150, w: 20, h: 20 }, workspace);
        expect(centre(clamped)[1]).toBe(100);
    });

    it(`leaves a viewport whose centre is already inside untouched`, () => {
        const inside: Viewport = { x: 40, y: 40, w: 20, h: 20 };
        const clamped = clampViewport(inside, workspace);
        expect(clamped.x).toBe(40);
        expect(clamped.y).toBe(40);
        expect(clamped.w).toBe(20);
        expect(clamped.h).toBe(20);
    });
});

describe(`fitViewport`, () => {
    it(`contains the bounds with margin at the requested aspect`, () => {
        const bounds: WorkspaceBounds = { minX: 10, minY: 20, maxX: 30, maxY: 25 };
        const vp = fitViewport(bounds, 0.5);
        // spanX 20 dominates spanY/aspect (5/0.5 = 10); w = 20 * (1 + 2*0.1).
        expect(vp.w).toBeCloseTo(24, 9);
        expect(vp.h).toBeCloseTo(12, 9);
        expect(vp.x).toBeCloseTo(8, 9);
        expect(vp.y).toBeCloseTo(16.5, 9);
        // Bounds strictly inside, i.e. there is real margin on every side.
        expect(vp.x).toBeLessThan(bounds.minX);
        expect(vp.x + vp.w).toBeGreaterThan(bounds.maxX);
        expect(vp.y).toBeLessThan(bounds.minY);
        expect(vp.y + vp.h).toBeGreaterThan(bounds.maxY);
    });

    it(`keeps h = w * aspect`, () => {
        const vp = fitViewport({ minX: 0, minY: 0, maxX: 40, maxY: 8 }, 0.75);
        expect(vp.h).toBeCloseTo(vp.w * 0.75, 9);
    });

    it(`floors a degenerate bounds to minSpan`, () => {
        const vp = fitViewport({ minX: 5, minY: 5, maxX: 5, maxY: 5 }, 0.75, {
            minSpan: 2
        });
        // spanX = spanY = 2 (minSpan floor); spanY/aspect = 2/0.75 dominates.
        expect(vp.w).toBeCloseTo((2 / 0.75) * 1.2, 9);
        expect(vp.h).toBeCloseTo(vp.w * 0.75, 9);
    });
});
