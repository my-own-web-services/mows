/** Snap-candidate resolution for drawing and dragging. Fixed priority:
 *  element endpoint > wall segment > grid — a corner the user aims at beats
 *  the grid, and walls attract opening/draw cursors along their whole length. */

import type { FloorplanElement, Vec2, WallElement } from "../types";
import { projectPointToWall, segmentCount } from "./wallGeometry";

export interface SnapOptions {
    /** Grid step in metres; ≤ 0 disables grid snapping. */
    gridSize: number;
    /** Endpoint/segment attraction radius in metres (derive from px via zoom). */
    toleranceM: number;
    /** Elements to ignore, e.g. the one currently being dragged. */
    excludeElementIds?: ReadonlySet<string>;
}

export type SnapResult =
    | { kind: `endpoint`; point: Vec2; elementId: string; vertexIndex: number }
    | {
          kind: `segment`;
          point: Vec2;
          elementId: string;
          segmentIndex: number;
          offset: number;
      }
    | { kind: `grid`; point: Vec2 };

const hasVertices = (
    element: FloorplanElement
): element is Extract<FloorplanElement, { points: Vec2[] }> =>
    element.kind === `wall` || element.kind === `zone` || element.kind === `stairs`;

export const snapToGrid = (p: Vec2, gridSize: number): Vec2 =>
    gridSize > 0
        ? [Math.round(p[0] / gridSize) * gridSize, Math.round(p[1] / gridSize) * gridSize]
        : p;

/** Best snap candidate for `raw`, or `null` when nothing applies (caller then
 *  uses the raw point). Hidden elements never attract. */
export const snapPoint = (
    raw: Vec2,
    elements: readonly FloorplanElement[],
    options: SnapOptions
): SnapResult | null => {
    const excluded = options.excludeElementIds;

    let endpoint: { d: number; result: SnapResult } | null = null;
    for (const element of elements) {
        if (excluded?.has(element.id) || element.hidden || !hasVertices(element)) continue;
        for (let i = 0; i < element.points.length; i++) {
            const v = element.points[i];
            const d = Math.hypot(raw[0] - v[0], raw[1] - v[1]);
            if (d <= options.toleranceM && (!endpoint || d < endpoint.d)) {
                endpoint = {
                    d,
                    result: {
                        kind: `endpoint`,
                        point: [v[0], v[1]],
                        elementId: element.id,
                        vertexIndex: i
                    }
                };
            }
        }
    }
    if (endpoint) return endpoint.result;

    let segment: { d: number; result: SnapResult } | null = null;
    for (const element of elements) {
        if (excluded?.has(element.id) || element.hidden || element.kind !== `wall`) continue;
        const wall = element as WallElement;
        if (segmentCount(wall) === 0) continue;
        const projection = projectPointToWall(raw, wall);
        if (
            projection.distance <= options.toleranceM &&
            (!segment || projection.distance < segment.d)
        ) {
            segment = {
                d: projection.distance,
                result: {
                    kind: `segment`,
                    point: projection.point,
                    elementId: wall.id,
                    segmentIndex: projection.segment,
                    offset: projection.offset
                }
            };
        }
    }
    if (segment) return segment.result;

    if (options.gridSize > 0) return { kind: `grid`, point: snapToGrid(raw, options.gridSize) };
    return null;
};
