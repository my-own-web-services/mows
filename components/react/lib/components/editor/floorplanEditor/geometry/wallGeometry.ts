/** Pure wall/opening geometry, kept out of React so the trickiest editor maths
 *  (openings subtracted from wall strokes, anchors surviving vertex edits,
 *  closed-ring wrap segments) is unit-testable. All lengths in metres. */

import type { OpeningElement, Vec2, WallAnchor, WallElement } from "../types";

/** Lengths below this are treated as degenerate (duplicate vertices …). */
const EPS = 1e-6;

export const distance = (a: Vec2, b: Vec2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Number of segments: closed walls include the wrap segment last→first. */
export const segmentCount = (wall: Pick<WallElement, `points` | `closed`>): number => {
    const n = wall.points.length;
    if (n < 2) return 0;
    return wall.closed ? n : n - 1;
};

/** Endpoints of segment `index` (wrap-aware). Callers must bound-check `index`. */
export const wallSegment = (
    wall: Pick<WallElement, `points` | `closed`>,
    index: number
): { a: Vec2; b: Vec2 } => {
    const n = wall.points.length;
    return { a: wall.points[index], b: wall.points[(index + 1) % n] };
};

export const segmentLength = (
    wall: Pick<WallElement, `points` | `closed`>,
    index: number
): number => {
    const { a, b } = wallSegment(wall, index);
    return distance(a, b);
};

/** Derived world-space placement of an opening on its wall. */
export interface OpeningPlacement {
    center: Vec2;
    /** Jamb points on the centreline, in segment direction. */
    start: Vec2;
    end: Vec2;
    /** Segment direction in degrees (atan2, y-down). */
    angleDeg: number;
    width: number;
    /**
     * `false` when the host segment is shorter than the opening width (or
     * degenerate): the opening is preserved but rendered as a warning glyph,
     * the wall stroke is NOT interrupted and 3D skips the subtraction.
     */
    valid: boolean;
}

export const getOpeningPlacement = (
    wall: WallElement,
    opening: OpeningElement
): OpeningPlacement => {
    const count = segmentCount(wall);
    const halfWidth = opening.width / 2;
    if (count === 0) {
        const p = wall.points[0] ?? ([0, 0] as Vec2);
        return {
            center: p,
            start: p,
            end: p,
            angleDeg: 0,
            width: opening.width,
            valid: false
        };
    }
    const segment = Math.min(Math.max(opening.wall.segment, 0), count - 1);
    const { a, b } = wallSegment(wall, segment);
    const length = distance(a, b);
    if (length < EPS) {
        return {
            center: a,
            start: a,
            end: a,
            angleDeg: 0,
            width: opening.width,
            valid: false
        };
    }
    const valid = opening.width <= length + EPS && opening.width > EPS;
    const offset = valid
        ? Math.min(Math.max(opening.wall.offset, halfWidth), length - halfWidth)
        : length / 2;
    const dx = (b[0] - a[0]) / length;
    const dy = (b[1] - a[1]) / length;
    const center: Vec2 = [a[0] + dx * offset, a[1] + dy * offset];
    return {
        center,
        start: [center[0] - dx * halfWidth, center[1] - dy * halfWidth],
        end: [center[0] + dx * halfWidth, center[1] + dy * halfWidth],
        angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
        width: opening.width,
        valid
    };
};

/** One stroke-able piece of wall centreline after subtracting openings. */
export interface WallRun {
    points: Vec2[];
    /** A fully solid closed wall comes back as one closed ring. */
    closed: boolean;
}

/** Merge overlapping/touching `[start, end]` intervals (input need not be sorted). */
const mergeIntervals = (intervals: [number, number][]): [number, number][] => {
    if (intervals.length === 0) return [];
    const sorted = [...intervals].sort((x, y) => x[0] - y[0]);
    const merged: [number, number][] = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
        const last = merged[merged.length - 1];
        const next = sorted[i];
        if (next[0] <= last[1] + EPS) {
            last[1] = Math.max(last[1], next[1]);
        } else {
            merged.push([next[0], next[1]]);
        }
    }
    return merged;
};

/**
 * The wall's centreline minus its (valid) openings, as polyline runs ready to
 * stroke with `strokeWidth = thickness`. Runs are stitched THROUGH shared
 * vertices so corners keep their joins; on closed walls the stitch also wraps
 * across the last→first segment, and a wall with no gaps at all returns a
 * single `closed: true` ring.
 */
export const computeWallSolidRuns = (
    wall: WallElement,
    openings: readonly OpeningElement[]
): WallRun[] => {
    const count = segmentCount(wall);
    if (count === 0) return [];

    // Solid intervals per segment: complement of the union of opening spans.
    const solidBySegment: [number, number][][] = [];
    for (let s = 0; s < count; s++) {
        const length = segmentLength(wall, s);
        const gaps: [number, number][] = [];
        for (const opening of openings) {
            if (opening.wall.wallId !== wall.id) continue;
            const seg = Math.min(Math.max(opening.wall.segment, 0), count - 1);
            if (seg !== s) continue;
            const placement = getOpeningPlacement(wall, opening);
            if (!placement.valid) continue; // too-large openings never break the stroke
            const half = opening.width / 2;
            const offset = Math.min(Math.max(opening.wall.offset, half), length - half);
            gaps.push([Math.max(0, offset - half), Math.min(length, offset + half)]);
        }
        const solids: [number, number][] = [];
        let cursor = 0;
        for (const [gapStart, gapEnd] of mergeIntervals(gaps)) {
            if (gapStart - cursor > EPS) solids.push([cursor, gapStart]);
            cursor = Math.max(cursor, gapEnd);
        }
        if (length - cursor > EPS || (length < EPS && cursor === 0)) {
            // Degenerate segments count as a zero-length solid so runs stitch
            // straight through duplicate vertices instead of splitting.
            solids.push([cursor, Math.max(length, cursor)]);
        }
        solidBySegment.push(solids);
    }

    const runs: WallRun[] = [];
    let current: Vec2[] | null = null;
    let currentEndsAtSegmentEnd = false;

    const pushPoint = (run: Vec2[], p: Vec2) => {
        const last = run[run.length - 1];
        if (!last || distance(last, p) > EPS) run.push(p);
    };

    for (let s = 0; s < count; s++) {
        const { a, b } = wallSegment(wall, s);
        const length = distance(a, b);
        const dir: Vec2 = length < EPS ? [0, 0] : [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
        const at = (offset: number): Vec2 => [a[0] + dir[0] * offset, a[1] + dir[1] * offset];

        const solids = solidBySegment[s];
        for (let i = 0; i < solids.length; i++) {
            const [start, end] = solids[i];
            const continues = current !== null && currentEndsAtSegmentEnd && start <= EPS;
            if (!continues) {
                if (current && current.length >= 2) runs.push({ points: current, closed: false });
                current = [at(start)];
            }
            pushPoint(current as Vec2[], at(end));
            currentEndsAtSegmentEnd = length - end <= EPS;
        }
        if (solids.length === 0) {
            if (current && current.length >= 2) runs.push({ points: current, closed: false });
            current = null;
            currentEndsAtSegmentEnd = false;
        }
    }
    if (current && current.length >= 2) runs.push({ points: current, closed: false });

    // Closed walls: a run ending at the wrap vertex joins the run starting there.
    if (wall.closed && runs.length > 0) {
        const first = runs[0];
        const last = runs[runs.length - 1];
        const firstStart = first.points[0];
        const lastEnd = last.points[last.points.length - 1];
        if (distance(firstStart, lastEnd) <= EPS) {
            if (runs.length === 1) {
                // Fully solid ring: drop the duplicated wrap point.
                const ring = first.points.slice(0, -1);
                if (ring.length >= 3) return [{ points: ring, closed: true }];
                return [first];
            }
            const merged = [...last.points.slice(0, -1), ...first.points];
            runs[0] = { points: merged, closed: false };
            runs.pop();
        }
    }
    return runs;
};

export interface WallProjection {
    segment: number;
    /** Metres from the segment start to the projected point. */
    offset: number;
    /** The projected point in world space. */
    point: Vec2;
    distance: number;
}

/** Closest point on the wall centreline; ties resolve to the lower segment index. */
export const projectPointToWall = (
    point: Vec2,
    wall: Pick<WallElement, `points` | `closed`>
): WallProjection => {
    const count = segmentCount(wall);
    let best: WallProjection = {
        segment: 0,
        offset: 0,
        point: wall.points[0] ?? [0, 0],
        distance: Infinity
    };
    for (let s = 0; s < count; s++) {
        const { a, b } = wallSegment(wall, s);
        const length = distance(a, b);
        let offset = 0;
        let projected: Vec2 = a;
        if (length >= EPS) {
            const t =
                ((point[0] - a[0]) * (b[0] - a[0]) + (point[1] - a[1]) * (b[1] - a[1])) /
                (length * length);
            offset = Math.min(Math.max(t, 0), 1) * length;
            projected = [
                a[0] + ((b[0] - a[0]) / length) * offset,
                a[1] + ((b[1] - a[1]) / length) * offset
            ];
        }
        const d = distance(point, projected);
        if (d < best.distance - EPS) {
            best = { segment: s, offset, point: projected, distance: d };
        }
    }
    return best;
};

/** Nearest wall within `maxDistanceM`, or null. Walls with < 2 points are skipped. */
export const findNearestWall = (
    point: Vec2,
    walls: readonly WallElement[],
    maxDistanceM: number
): ({ wallId: string } & WallProjection) | null => {
    let best: ({ wallId: string } & WallProjection) | null = null;
    for (const wall of walls) {
        if (segmentCount(wall) === 0) continue;
        const projection = projectPointToWall(point, wall);
        if (projection.distance <= maxDistanceM && (!best || projection.distance < best.distance)) {
            best = { wallId: wall.id, ...projection };
        }
    }
    return best;
};

/**
 * Keep an opening centre inside its segment. When the segment cannot host the
 * opening at all (`width + 2·margin > length`) the centre parks at `length/2`
 * — the opening is preserved, only its placement reports invalid.
 */
export const clampOpeningOffset = (
    segmentLength: number,
    width: number,
    offset: number,
    marginM = 0
): number => {
    const half = width / 2 + marginM;
    if (half * 2 > segmentLength) return segmentLength / 2;
    return Math.min(Math.max(offset, half), segmentLength - half);
};

/** Re-anchor an opening onto (possibly re-shaped) `wall` by its old world centre. */
export const reanchorOpening = (previousWorldCenter: Vec2, wall: WallElement): WallAnchor => {
    const projection = projectPointToWall(previousWorldCenter, wall);
    return {
        wallId: wall.id,
        segment: projection.segment,
        offset: projection.offset
    };
};

/**
 * After any wall-geometry change: clamp every opening of `wall` back onto a
 * valid segment index and inside its segment. Unchanged openings keep their
 * object identity so React re-renders stay minimal.
 */
export const clampWallOpenings = (
    wall: WallElement,
    openings: readonly OpeningElement[]
): OpeningElement[] => {
    const count = segmentCount(wall);
    return openings.map((opening) => {
        if (opening.wall.wallId !== wall.id || count === 0) return opening;
        const segment = Math.min(Math.max(opening.wall.segment, 0), count - 1);
        const offset = clampOpeningOffset(
            segmentLength(wall, segment),
            opening.width,
            opening.wall.offset
        );
        if (segment === opening.wall.segment && Math.abs(offset - opening.wall.offset) <= EPS)
            return opening;
        return { ...opening, wall: { ...opening.wall, segment, offset } };
    });
};
