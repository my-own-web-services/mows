/** Bounding box of a level's content (elements + background extent) for
 *  fit-to-content. Falls back to a comfortable origin area when empty. */

import type { BackgroundImage, FloorplanElement, Vec2 } from "../types";
import type { WorkspaceBounds } from "./transform";

const EMPTY_FALLBACK: WorkspaceBounds = { minX: 0, minY: 0, maxX: 20, maxY: 15 };

export const contentBounds = (
    elements: readonly FloorplanElement[],
    background?: BackgroundImage | null,
    backgroundSize?: { widthM: number; heightM: number } | null
): WorkspaceBounds => {
    const xs: number[] = [];
    const ys: number[] = [];
    const push = (p: Vec2) => {
        xs.push(p[0]);
        ys.push(p[1]);
    };
    for (const element of elements) {
        if (element.hidden) continue;
        if (`points` in element) {
            element.points.forEach(push);
        } else if (`position` in element) {
            const size = `size` in element && element.size ? element.size : [1, 1];
            const reach = Math.hypot(size[0], size[1]) / 2;
            push([element.position[0] - reach, element.position[1] - reach]);
            push([element.position[0] + reach, element.position[1] + reach]);
        }
        // Openings live on their wall and add no extent of their own.
    }
    if (background && backgroundSize) {
        push(background.origin);
        push([
            background.origin[0] + backgroundSize.widthM,
            background.origin[1] + backgroundSize.heightM
        ]);
    }
    if (xs.length === 0) return EMPTY_FALLBACK;
    return {
        minX: Math.min(...xs),
        minY: Math.min(...ys),
        maxX: Math.max(...xs),
        maxY: Math.max(...ys)
    };
};
