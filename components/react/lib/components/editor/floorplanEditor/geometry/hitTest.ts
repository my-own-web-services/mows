/** Geometric hit-testing for canvas picking and marquee selection. DOM paint
 *  order decides between overlapping targets; these functions only answer
 *  "does this shape contain/intersect that point/rect" in world metres. */

import type { FloorplanElement, OpeningElement, Vec2, WallElement } from "../types";
import { getOpeningPlacement, segmentCount } from "./wallGeometry";

export const distancePointToSegment = (p: Vec2, a: Vec2, b: Vec2): number => {
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const lengthSq = abx * abx + aby * aby;
    if (lengthSq === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    const t = Math.min(Math.max(((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / lengthSq, 0), 1);
    return Math.hypot(p[0] - (a[0] + abx * t), p[1] - (a[1] + aby * t));
};

/** Is `p` within `strokeWidth / 2` of the polyline (wrap-aware for closed)? */
export const polylineHit = (
    p: Vec2,
    points: readonly Vec2[],
    closed: boolean,
    strokeWidth: number
): boolean => {
    const n = points.length;
    if (n < 2) return false;
    const half = strokeWidth / 2;
    const count = closed ? n : n - 1;
    for (let i = 0; i < count; i++) {
        if (distancePointToSegment(p, points[i], points[(i + 1) % n]) <= half) return true;
    }
    return false;
};

/** Even-odd point-in-polygon. */
export const polygonHit = (p: Vec2, points: readonly Vec2[]): boolean => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i];
        const [xj, yj] = points[j];
        if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi)
            inside = !inside;
    }
    return inside;
};

/** Nearest vertex within `radius`, or `null`. */
export const vertexHit = (
    p: Vec2,
    vertices: readonly Vec2[],
    radius: number
): { index: number; distance: number } | null => {
    let best: { index: number; distance: number } | null = null;
    for (let i = 0; i < vertices.length; i++) {
        const d = Math.hypot(p[0] - vertices[i][0], p[1] - vertices[i][1]);
        if (d <= radius && (!best || d < best.distance)) best = { index: i, distance: d };
    }
    return best;
};

export interface WorldRect {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

export const normalizeRect = (a: Vec2, b: Vec2): WorldRect => ({
    minX: Math.min(a[0], b[0]),
    minY: Math.min(a[1], b[1]),
    maxX: Math.max(a[0], b[0]),
    maxY: Math.max(a[1], b[1])
});

const pointInRect = (p: Vec2, r: WorldRect): boolean =>
    p[0] >= r.minX && p[0] <= r.maxX && p[1] >= r.minY && p[1] <= r.maxY;

const segmentsIntersect = (a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): boolean => {
    const cross = (o: Vec2, p: Vec2, q: Vec2) =>
        (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
    const d1 = cross(b1, b2, a1);
    const d2 = cross(b1, b2, a2);
    const d3 = cross(a1, a2, b1);
    const d4 = cross(a1, a2, b2);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
};

export const segmentIntersectsRect = (a: Vec2, b: Vec2, r: WorldRect): boolean => {
    if (pointInRect(a, r) || pointInRect(b, r)) return true;
    const corners: Vec2[] = [
        [r.minX, r.minY],
        [r.maxX, r.minY],
        [r.maxX, r.maxY],
        [r.minX, r.maxY]
    ];
    for (let i = 0; i < 4; i++) {
        if (segmentsIntersect(a, b, corners[i], corners[(i + 1) % 4])) return true;
    }
    return false;
};

const rotatedFootprint = (center: Vec2, size: Vec2, rotationDeg: number): Vec2[] => {
    const rad = (rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const hw = size[0] / 2;
    const hd = size[1] / 2;
    return (
        [
            [-hw, -hd],
            [hw, -hd],
            [hw, hd],
            [-hw, hd]
        ] as Vec2[]
    ).map(([x, y]) => [center[0] + x * cos - y * sin, center[1] + x * sin + y * cos]);
};

const polylineIntersectsRect = (
    points: readonly Vec2[],
    closed: boolean,
    r: WorldRect
): boolean => {
    const n = points.length;
    if (n === 1) return pointInRect(points[0], r);
    const count = closed ? n : n - 1;
    for (let i = 0; i < count; i++) {
        if (segmentIntersectsRect(points[i], points[(i + 1) % n], r)) return true;
    }
    // Rect fully inside a closed shape counts as intersecting.
    if (closed && n >= 3 && polygonHit([r.minX, r.minY], points)) return true;
    return false;
};

/**
 * Ids of elements a marquee rectangle selects (intersection semantics).
 * Openings select via their derived placement on the host wall; hidden and
 * locked elements never select.
 */
export const marqueeSelect = (rect: WorldRect, elements: readonly FloorplanElement[]): string[] => {
    const walls = new Map<string, WallElement>();
    for (const element of elements) if (element.kind === `wall`) walls.set(element.id, element);

    const hits: string[] = [];
    for (const element of elements) {
        if (element.hidden || element.locked) continue;
        switch (element.kind) {
            case `wall`:
                if (
                    segmentCount(element) > 0 &&
                    polylineIntersectsRect(element.points, element.closed, rect)
                ) {
                    hits.push(element.id);
                }
                break;
            case `zone`:
            case `stairs`:
                if (polylineIntersectsRect(element.points, true, rect)) hits.push(element.id);
                break;
            case `door`:
            case `window`: {
                const wall = walls.get(element.wall.wallId);
                if (!wall) break;
                const placement = getOpeningPlacement(wall, element as OpeningElement);
                if (segmentIntersectsRect(placement.start, placement.end, rect))
                    hits.push(element.id);
                break;
            }
            case `fixture`:
                if (
                    polylineIntersectsRect(
                        rotatedFootprint(element.position, element.size, element.rotationDeg),
                        true,
                        rect
                    )
                ) {
                    hits.push(element.id);
                }
                break;
            case `custom`: {
                const size = element.size ?? ([0.5, 0.5] as Vec2);
                if (
                    polylineIntersectsRect(
                        rotatedFootprint(element.position, size, element.rotationDeg),
                        true,
                        rect
                    )
                ) {
                    hits.push(element.id);
                }
                break;
            }
        }
    }
    return hits;
};
