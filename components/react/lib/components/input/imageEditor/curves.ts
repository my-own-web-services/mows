/**
 * CurvesValue conversion helpers. Flat `number[][]` arrays (one `[x, y]` pair
 * per control point) versus MOWS `ColorCurves` `{x,y}` point objects. Shared by
 * the live editor preview and the client-side publish-master render (#107) so
 * both convert identically.
 */
import {
    type ColorCurvesValue,
    DEFAULT_COLOR_CURVES_VALUE,
} from "../colorCurves/applyCurves";
import type { CurvesValue } from "./types";

/** Upper bound on tone-curve control points per channel. A real curve has at most a
 *  handful; the LUT has 256 slots, so anything beyond that is redundant. Capping
 *  here stops adversarial curve data from driving the O(256 × points) LUT build into
 *  a CPU-DoS on every viewer (#157). */
export const MAX_CURVE_POINTS = 256;

export const curvesFromArrays = (apiCurves: CurvesValue | null | undefined): ColorCurvesValue => {
    const toPoints = (pts: number[][] | null | undefined) =>
        pts && pts.length > 0
            ? pts.slice(0, MAX_CURVE_POINTS).map((p) => ({ x: p[0] ?? 0, y: p[1] ?? 0 }))
            : DEFAULT_COLOR_CURVES_VALUE.rgb;
    return {
        rgb: toPoints(apiCurves?.rgb),
        r: toPoints(apiCurves?.r),
        g: toPoints(apiCurves?.g),
        b: toPoints(apiCurves?.b),
    };
}

export const curvesToArrays = (cv: ColorCurvesValue): CurvesValue => {
    const toArr = (pts: ReadonlyArray<{ x: number; y: number }>) => pts.map((p) => [p.x, p.y]);
    return {
        rgb: toArr(cv.rgb),
        r: toArr(cv.r),
        g: toArr(cv.g),
        b: toArr(cv.b),
    };
}
