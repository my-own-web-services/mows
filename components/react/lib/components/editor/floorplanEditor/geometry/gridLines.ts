/** Grid line generation for the visible viewport, clipped to the workspace.
 *  Minor lines vanish when their on-screen spacing gets too dense to read. */

import type { Viewport, WorkspaceBounds } from "./transform";

/** Minor grid lines are suppressed below this on-screen spacing. */
const MIN_MINOR_SPACING_PX = 8;

/** Safety cap so a pathological span can never render thousands of lines. */
const MAX_LINES_PER_AXIS = 400;

export interface GridLines {
    /** X coordinates of vertical lines / Y coordinates of horizontal lines. */
    minor: { xs: number[]; ys: number[] };
    major: { xs: number[]; ys: number[] };
    /** The world range the lines span (workspace ∩ viewport). */
    extent: WorkspaceBounds | null;
}

const range = (min: number, max: number, step: number): number[] => {
    const out: number[] = [];
    const first = Math.ceil(min / step) * step;
    for (let v = first; v <= max + 1e-9 && out.length < MAX_LINES_PER_AXIS; v += step) {
        out.push(Math.round(v / step) * step);
    }
    return out;
};

export const computeGridLines = (
    viewport: Viewport,
    workspace: WorkspaceBounds,
    pxPerMetre: number,
    minorStep: number,
    majorStep: number
): GridLines => {
    const minX = Math.max(viewport.x, workspace.minX);
    const maxX = Math.min(viewport.x + viewport.w, workspace.maxX);
    const minY = Math.max(viewport.y, workspace.minY);
    const maxY = Math.min(viewport.y + viewport.h, workspace.maxY);
    if (minX >= maxX || minY >= maxY) {
        return {
            minor: { xs: [], ys: [] },
            major: { xs: [], ys: [] },
            extent: null
        };
    }
    const extent = { minX, minY, maxX, maxY };

    const majorXs = range(minX, maxX, majorStep);
    const majorYs = range(minY, maxY, majorStep);

    const minorVisible = minorStep > 0 && minorStep * pxPerMetre >= MIN_MINOR_SPACING_PX;
    const isMajor = (v: number) => Math.abs(v / majorStep - Math.round(v / majorStep)) < 1e-9;
    const minorXs = minorVisible ? range(minX, maxX, minorStep).filter((v) => !isMajor(v)) : [];
    const minorYs = minorVisible ? range(minY, maxY, minorStep).filter((v) => !isMajor(v)) : [];

    return {
        minor: { xs: minorXs, ys: minorYs },
        major: { xs: majorXs, ys: majorYs },
        extent
    };
};
