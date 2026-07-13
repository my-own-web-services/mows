import { describe, expect, it } from "vitest";

import type { DoorElement, Vec2, WallElement, WindowElement } from "../types";
import {
    clampOpeningOffset,
    clampWallOpenings,
    computeWallSolidRuns,
    findNearestWall,
    getOpeningPlacement,
    projectPointToWall,
    reanchorOpening,
    segmentCount
} from "./wallGeometry";

const wall = (points: Vec2[], closed = false, id = `w1`): WallElement => ({
    id,
    kind: `wall`,
    points,
    closed,
    thickness: 0.2,
    height: 2.7,
    baseHeight: 0,
    zOrder: 0
});

const door = (
    anchor: { wallId?: string; segment: number; offset: number },
    width = 1,
    id = `d1`
): DoorElement => ({
    id,
    kind: `door`,
    wall: {
        wallId: anchor.wallId ?? `w1`,
        segment: anchor.segment,
        offset: anchor.offset
    },
    width,
    height: 2.1,
    hinge: `start`,
    swingSide: `left`,
    zOrder: 0
});

const window_ = (
    anchor: { segment: number; offset: number },
    width = 1,
    id = `n1`
): WindowElement => ({
    id,
    kind: `window`,
    wall: { wallId: `w1`, segment: anchor.segment, offset: anchor.offset },
    width,
    sillHeight: 0.9,
    height: 1.2,
    zOrder: 0
});

const straight = wall([
    [0, 0],
    [10, 0]
]);

const square = wall(
    [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10]
    ],
    true
);

describe(`segmentCount`, () => {
    it(`counts open and closed walls (closed includes the wrap segment)`, () => {
        expect(segmentCount(straight)).toBe(1);
        expect(segmentCount(square)).toBe(4);
        expect(segmentCount(wall([[0, 0]]))).toBe(0);
    });
});

describe(`getOpeningPlacement`, () => {
    it(`places the centre at the anchor offset with jambs half a width out`, () => {
        const p = getOpeningPlacement(straight, door({ segment: 0, offset: 3 }));
        expect(p.valid).toBe(true);
        expect(p.center).toEqual([3, 0]);
        expect(p.start).toEqual([2.5, 0]);
        expect(p.end).toEqual([3.5, 0]);
        expect(p.angleDeg).toBeCloseTo(0, 9);
    });

    it(`clamps an off-segment offset so the opening stays inside`, () => {
        const p = getOpeningPlacement(straight, door({ segment: 0, offset: 0.1 }));
        expect(p.valid).toBe(true);
        expect(p.center[0]).toBeCloseTo(0.5, 9);
    });

    it(`reports invalid (parked at mid-segment) when the segment is too short`, () => {
        const p = getOpeningPlacement(straight, door({ segment: 0, offset: 5 }, 12));
        expect(p.valid).toBe(false);
        expect(p.center[0]).toBeCloseTo(5, 9);
    });

    it(`handles the wrap segment of a closed wall`, () => {
        const p = getOpeningPlacement(square, door({ segment: 3, offset: 5 }));
        expect(p.valid).toBe(true);
        // Segment 3 runs from [0,10] back to [0,0].
        expect(p.center[0]).toBeCloseTo(0, 9);
        expect(p.center[1]).toBeCloseTo(5, 9);
        expect(p.angleDeg).toBeCloseTo(-90, 9);
    });

    it(`is invalid on a degenerate wall`, () => {
        const p = getOpeningPlacement(wall([[1, 1]]), door({ segment: 0, offset: 0 }));
        expect(p.valid).toBe(false);
    });
});

describe(`computeWallSolidRuns`, () => {
    it(`returns the whole open polyline when there are no openings`, () => {
        const runs = computeWallSolidRuns(straight, []);
        expect(runs).toEqual([{ points: straight.points, closed: false }]);
    });

    it(`returns one closed ring for a fully solid closed wall`, () => {
        const runs = computeWallSolidRuns(square, []);
        expect(runs).toHaveLength(1);
        expect(runs[0].closed).toBe(true);
        expect(runs[0].points).toEqual(square.points);
    });

    it(`splits an open wall around a door`, () => {
        const runs = computeWallSolidRuns(straight, [door({ segment: 0, offset: 5 }, 2)]);
        expect(runs).toEqual([
            {
                points: [
                    [0, 0],
                    [4, 0]
                ],
                closed: false
            },
            {
                points: [
                    [6, 0],
                    [10, 0]
                ],
                closed: false
            }
        ]);
    });

    it(`stitches runs through a corner vertex`, () => {
        const lShape = wall([
            [0, 0],
            [10, 0],
            [10, 10]
        ]);
        const runs = computeWallSolidRuns(lShape, [door({ segment: 0, offset: 5 }, 1)]);
        expect(runs).toHaveLength(2);
        expect(runs[0].points).toEqual([
            [0, 0],
            [4.5, 0]
        ]);
        // The second run continues through the corner [10,0] into segment 1.
        expect(runs[1].points).toEqual([
            [5.5, 0],
            [10, 0],
            [10, 10]
        ]);
    });

    it(`wraps a closed wall's runs across the last→first vertex`, () => {
        const runs = computeWallSolidRuns(square, [door({ segment: 0, offset: 5 }, 2)]);
        expect(runs).toHaveLength(1);
        expect(runs[0].closed).toBe(false);
        expect(runs[0].points).toEqual([
            [6, 0],
            [10, 0],
            [10, 10],
            [0, 10],
            [0, 0],
            [4, 0]
        ]);
    });

    it(`merges overlapping openings into one gap`, () => {
        const runs = computeWallSolidRuns(straight, [
            door({ segment: 0, offset: 4 }, 2),
            window_({ segment: 0, offset: 5 }, 2)
        ]);
        expect(runs).toEqual([
            {
                points: [
                    [0, 0],
                    [3, 0]
                ],
                closed: false
            },
            {
                points: [
                    [6, 0],
                    [10, 0]
                ],
                closed: false
            }
        ]);
    });

    it(`keeps the stroke solid where an opening does not fit`, () => {
        const runs = computeWallSolidRuns(straight, [door({ segment: 0, offset: 5 }, 12)]);
        expect(runs).toEqual([{ points: straight.points, closed: false }]);
    });

    it(`ignores openings anchored to other walls`, () => {
        const runs = computeWallSolidRuns(straight, [
            door({ wallId: `other`, segment: 0, offset: 5 })
        ]);
        expect(runs).toEqual([{ points: straight.points, closed: false }]);
    });

    it(`stitches straight through duplicate (zero-length) vertices`, () => {
        const dup = wall([
            [0, 0],
            [5, 0],
            [5, 0],
            [10, 0]
        ]);
        const runs = computeWallSolidRuns(dup, []);
        expect(runs).toHaveLength(1);
        expect(runs[0].points).toEqual([
            [0, 0],
            [5, 0],
            [10, 0]
        ]);
    });
});

describe(`projectPointToWall`, () => {
    it(`projects perpendicular onto the nearest segment`, () => {
        const p = projectPointToWall([3, 2], straight);
        expect(p).toEqual({ segment: 0, offset: 3, point: [3, 0], distance: 2 });
    });

    it(`clamps beyond the segment end`, () => {
        const p = projectPointToWall([12, 1], straight);
        expect(p.segment).toBe(0);
        expect(p.offset).toBeCloseTo(10, 9);
        expect(p.point).toEqual([10, 0]);
    });

    it(`resolves corner ties to the lower segment index`, () => {
        const lShape = wall([
            [0, 0],
            [10, 0],
            [10, 10]
        ]);
        const p = projectPointToWall([10, 0], lShape);
        expect(p.segment).toBe(0);
        expect(p.distance).toBeCloseTo(0, 9);
    });
});

describe(`findNearestWall`, () => {
    it(`returns the closest wall within the radius, null outside`, () => {
        const far = wall(
            [
                [0, 50],
                [10, 50]
            ],
            false,
            `w2`
        );
        const hit = findNearestWall([3, 1], [far, straight], 2);
        expect(hit?.wallId).toBe(`w1`);
        expect(findNearestWall([3, 30], [far, straight], 2)).toBeNull();
    });

    it(`skips degenerate walls`, () => {
        expect(findNearestWall([0, 0], [wall([[0, 0]], false, `w3`)], 5)).toBeNull();
    });
});

describe(`clampOpeningOffset`, () => {
    it(`clamps into [half, length - half]`, () => {
        expect(clampOpeningOffset(10, 2, 0)).toBe(1);
        expect(clampOpeningOffset(10, 2, 9.9)).toBe(9);
        expect(clampOpeningOffset(10, 2, 5)).toBe(5);
    });

    it(`parks at mid-segment when the opening cannot fit`, () => {
        expect(clampOpeningOffset(1, 2, 0.3)).toBe(0.5);
    });

    it(`honours an extra margin`, () => {
        expect(clampOpeningOffset(10, 2, 0, 0.5)).toBe(1.5);
    });
});

describe(`reanchorOpening`, () => {
    it(`re-anchors by world centre after a wall reshape`, () => {
        const reshaped = wall([
            [0, 0],
            [4, 0],
            [10, 0]
        ]);
        const anchor = reanchorOpening([7, 0.2], reshaped);
        expect(anchor).toEqual({ wallId: `w1`, segment: 1, offset: 3 });
    });
});

describe(`clampWallOpenings`, () => {
    it(`keeps object identity for openings that are already valid`, () => {
        const d = door({ segment: 0, offset: 5 });
        const [result] = clampWallOpenings(straight, [d]);
        expect(result).toBe(d);
    });

    it(`clamps stale segment indices and offsets`, () => {
        const d = door({ segment: 4, offset: 25 });
        const [result] = clampWallOpenings(straight, [d]);
        expect(result.wall.segment).toBe(0);
        expect(result.wall.offset).toBeCloseTo(9.5, 9);
    });

    it(`leaves openings of other walls untouched`, () => {
        const foreign = door({ wallId: `other`, segment: 9, offset: 99 });
        const [result] = clampWallOpenings(straight, [foreign]);
        expect(result).toBe(foreign);
    });
});
