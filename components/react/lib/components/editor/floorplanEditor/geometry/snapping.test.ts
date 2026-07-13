import { describe, expect, it } from "vitest";

import type { FixtureElement, FloorplanElement, WallElement, ZoneElement } from "../types";
import { snapPoint, snapToGrid, type SnapOptions } from "./snapping";

const wall: WallElement = {
    id: `w1`,
    kind: `wall`,
    points: [
        [0, 0],
        [10, 0]
    ],
    closed: false,
    thickness: 0.2,
    height: 2.7,
    baseHeight: 0,
    zOrder: 0
};

const zone: ZoneElement = {
    id: `z1`,
    kind: `zone`,
    points: [
        [20, 20],
        [30, 20],
        [30, 30],
        [20, 30]
    ],
    zOrder: 1
};

const fixture: FixtureElement = {
    id: `f1`,
    kind: `fixture`,
    position: [50, 50],
    rotationDeg: 0,
    size: [1, 0.6],
    height: 1,
    baseHeight: 0,
    zOrder: 2
};

const elements: FloorplanElement[] = [wall, zone, fixture];

const opts = (over: Partial<SnapOptions> = {}): SnapOptions => ({
    gridSize: 0.25,
    toleranceM: 0.3,
    ...over
});

describe(`snapToGrid`, () => {
    it(`rounds to the nearest grid multiple`, () => {
        expect(snapToGrid([1.06, 2.19], 0.25)).toEqual([1, 2.25]);
    });

    it(`rounds negative coordinates half-up (toward +Infinity)`, () => {
        // -0.13 / 0.25 = -0.52 → Math.round = -1 → -0.25.
        expect(snapToGrid([-0.13, -0.13], 0.25)).toEqual([-0.25, -0.25]);
        // Exact halves round toward +Infinity: -0.125/0.25 = -0.5 → 0 (Math.round(-0.5) === -0,
        // i.e. zero, not -0.25); 0.125/0.25 = 0.5 → 1.
        const [nx] = snapToGrid([-0.125, 0], 0.25);
        expect(nx).toBeCloseTo(0, 9);
        const [px] = snapToGrid([0.125, 0], 0.25);
        expect(px).toBe(0.25);
    });

    it(`passes the point through when the grid is disabled`, () => {
        expect(snapToGrid([1.23, 4.56], 0)).toEqual([1.23, 4.56]);
    });
});

describe(`snapPoint priority`, () => {
    it(`prefers an endpoint over a segment near a wall vertex`, () => {
        const result = snapPoint([0.1, 0.1], elements, opts());
        expect(result?.kind).toBe(`endpoint`);
        if (result?.kind === `endpoint`) {
            expect(result.elementId).toBe(`w1`);
            expect(result.vertexIndex).toBe(0);
            expect(result.point).toEqual([0, 0]);
        }
    });

    it(`snaps to a wall segment (beating grid) along its length`, () => {
        const result = snapPoint([5, 0.1], elements, opts());
        expect(result?.kind).toBe(`segment`);
        if (result?.kind === `segment`) {
            expect(result.elementId).toBe(`w1`);
            expect(result.segmentIndex).toBe(0);
            expect(result.offset).toBeCloseTo(5, 9);
            expect(result.point[0]).toBeCloseTo(5, 9);
            expect(result.point[1]).toBeCloseTo(0, 9);
        }
    });

    it(`falls back to the grid when far from everything`, () => {
        const result = snapPoint([3.1, 3.1], elements, opts());
        expect(result?.kind).toBe(`grid`);
        if (result?.kind === `grid`) {
            expect(result.point).toEqual([3, 3]);
        }
    });

    it(`attracts to a zone vertex (endpoint) but not to a fixture`, () => {
        const nearZone = snapPoint([20.05, 20.05], elements, opts());
        expect(nearZone?.kind).toBe(`endpoint`);
        if (nearZone?.kind === `endpoint`) {
            expect(nearZone.elementId).toBe(`z1`);
            expect(nearZone.vertexIndex).toBe(0);
        }
        // A fixture centre never attracts: the nearby point resolves to grid.
        const nearFixture = snapPoint([50.05, 50.05], elements, opts());
        expect(nearFixture?.kind).toBe(`grid`);
        if (nearFixture?.kind === `grid`) {
            expect(nearFixture.point).toEqual([50, 50]);
        }
    });
});

describe(`snapPoint tolerance and filtering`, () => {
    it(`falls through to grid just outside the tolerance`, () => {
        // 0.4 m from the vertex AND from the segment, both > tolerance 0.3.
        const result = snapPoint([0, 0.4], elements, opts());
        expect(result?.kind).toBe(`grid`);
        if (result?.kind === `grid`) {
            expect(result.point).toEqual([0, 0.5]);
        }
    });

    it(`skips excluded elements entirely`, () => {
        const result = snapPoint(
            [0.1, 0.1],
            elements,
            opts({ excludeElementIds: new Set([`w1`]) })
        );
        expect(result?.kind).toBe(`grid`);
        if (result?.kind === `grid`) {
            expect(result.point).toEqual([0, 0]);
        }
    });

    it(`never attracts to a hidden element`, () => {
        const hidden: FloorplanElement[] = [{ ...wall, hidden: true }];
        const result = snapPoint([0.1, 0.1], hidden, opts());
        expect(result?.kind).toBe(`grid`);
        if (result?.kind === `grid`) {
            expect(result.point).toEqual([0, 0]);
        }
    });

    it(`returns null with no grid and nothing in range`, () => {
        expect(snapPoint([50, 50], [wall], opts({ gridSize: 0 }))).toBeNull();
    });
});
