import { describe, expect, it } from "vitest";

import type {
    DoorElement,
    FixtureElement,
    FloorplanElement,
    Vec2,
    WallElement,
    ZoneElement
} from "../types";
import {
    distancePointToSegment,
    marqueeSelect,
    normalizeRect,
    polygonHit,
    polylineHit,
    segmentIntersectsRect,
    vertexHit,
    type WorldRect
} from "./hitTest";

describe(`distancePointToSegment`, () => {
    it(`measures the perpendicular distance to the interior`, () => {
        expect(distancePointToSegment([5, 3], [0, 0], [10, 0])).toBeCloseTo(3, 9);
    });

    it(`clamps to the nearer endpoint when the projection falls beyond it`, () => {
        expect(distancePointToSegment([15, 0], [0, 0], [10, 0])).toBeCloseTo(5, 9);
        expect(distancePointToSegment([-5, 0], [0, 0], [10, 0])).toBeCloseTo(5, 9);
    });

    it(`falls back to point distance for a zero-length segment`, () => {
        expect(distancePointToSegment([5, 6], [2, 2], [2, 2])).toBeCloseTo(5, 9);
    });
});

describe(`polylineHit`, () => {
    const line: Vec2[] = [
        [0, 0],
        [10, 0]
    ];

    it(`hits inside half the stroke width and misses outside it`, () => {
        expect(polylineHit([5, 0.4], line, false, 1)).toBe(true);
        expect(polylineHit([5, 0.6], line, false, 1)).toBe(false);
    });

    it(`hit-tests the wrap segment only when closed`, () => {
        // Square; the left edge exists only as the wrap segment last→first.
        const square: Vec2[] = [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 10]
        ];
        expect(polylineHit([0.3, 5], square, true, 1)).toBe(true);
        expect(polylineHit([0.3, 5], square, false, 1)).toBe(false);
    });
});

describe(`polygonHit`, () => {
    // L-shape: the [4,4] notch is outside, distinguishing it from the convex hull.
    const lShape: Vec2[] = [
        [0, 0],
        [6, 0],
        [6, 2],
        [2, 2],
        [2, 6],
        [0, 6]
    ];

    it(`accepts an interior point of a convex polygon`, () => {
        const square: Vec2[] = [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 10]
        ];
        expect(polygonHit([5, 5], square)).toBe(true);
        expect(polygonHit([15, 5], square)).toBe(false);
    });

    it(`respects concavity in a non-convex polygon`, () => {
        expect(polygonHit([1, 4], lShape)).toBe(true);
        expect(polygonHit([4, 4], lShape)).toBe(false);
    });
});

describe(`vertexHit`, () => {
    const vertices: Vec2[] = [
        [0, 0],
        [1, 0]
    ];

    it(`returns the nearest vertex within the radius`, () => {
        const hit = vertexHit([0.6, 0], vertices, 1);
        expect(hit?.index).toBe(1);
        expect(hit?.distance).toBeCloseTo(0.4, 9);
    });

    it(`returns null when every vertex is outside the radius`, () => {
        expect(vertexHit([100, 100], vertices, 1)).toBeNull();
    });
});

describe(`normalizeRect`, () => {
    it(`orders the corners regardless of input order`, () => {
        expect(normalizeRect([10, 2], [3, 8])).toEqual({
            minX: 3,
            minY: 2,
            maxX: 10,
            maxY: 8
        });
    });
});

describe(`segmentIntersectsRect`, () => {
    const rect: WorldRect = { minX: 0, minY: 0, maxX: 10, maxY: 10 };

    it(`hits when an endpoint is inside`, () => {
        expect(segmentIntersectsRect([5, 5], [50, 50], rect)).toBe(true);
    });

    it(`hits when both endpoints are outside but the segment crosses`, () => {
        expect(segmentIntersectsRect([-5, 5], [15, 5], rect)).toBe(true);
    });

    it(`misses when the segment stays fully outside`, () => {
        expect(segmentIntersectsRect([-5, -5], [-5, 15], rect)).toBe(false);
    });
});

describe(`marqueeSelect`, () => {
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

    const door: DoorElement = {
        id: `d1`,
        kind: `door`,
        wall: { wallId: `w1`, segment: 0, offset: 5 },
        width: 1,
        height: 2.1,
        hinge: `start`,
        swingSide: `left`,
        zOrder: 1
    };

    it(`selects a wall the rectangle crosses`, () => {
        const rect: WorldRect = { minX: 5, minY: -1, maxX: 6, maxY: 1 };
        expect(marqueeSelect(rect, [wall])).toEqual([`w1`]);
    });

    it(`selects a zone that fully contains the rectangle`, () => {
        const zone: ZoneElement = {
            id: `z1`,
            kind: `zone`,
            points: [
                [0, 0],
                [20, 0],
                [20, 20],
                [0, 20]
            ],
            zOrder: 0
        };
        const rect: WorldRect = { minX: 5, minY: 5, maxX: 6, maxY: 6 };
        expect(marqueeSelect(rect, [zone])).toEqual([`z1`]);
    });

    it(`selects a door only when the rect intersects its placement on the wall`, () => {
        // Door centre sits at 5 m along the wall, jambs at 4.5 and 5.5.
        const onDoor: WorldRect = { minX: 4, minY: -1, maxX: 6, maxY: 1 };
        expect(marqueeSelect(onDoor, [wall, door])).toContain(`d1`);
        const awayFromDoor: WorldRect = { minX: 0, minY: -1, maxX: 1, maxY: 1 };
        expect(marqueeSelect(awayFromDoor, [wall, door])).not.toContain(`d1`);
    });

    it(`selects a fixture by its rotated footprint`, () => {
        const base: FixtureElement = {
            id: `f1`,
            kind: `fixture`,
            position: [50, 50],
            rotationDeg: 45,
            size: [4, 1],
            height: 1,
            baseHeight: 0,
            zOrder: 0
        };
        // (51,51) lies inside the 45°-rotated footprint but outside the axis-aligned one.
        const rect: WorldRect = { minX: 50.9, minY: 50.9, maxX: 51.1, maxY: 51.1 };
        expect(marqueeSelect(rect, [base])).toEqual([`f1`]);
        expect(marqueeSelect(rect, [{ ...base, rotationDeg: 0 }])).toEqual([]);
    });

    it(`never selects hidden or locked elements`, () => {
        const rect: WorldRect = { minX: 5, minY: -1, maxX: 6, maxY: 1 };
        const mixed: FloorplanElement[] = [
            wall,
            { ...wall, id: `hidden`, hidden: true },
            { ...wall, id: `locked`, locked: true }
        ];
        expect(marqueeSelect(rect, mixed)).toEqual([`w1`]);
    });
});
