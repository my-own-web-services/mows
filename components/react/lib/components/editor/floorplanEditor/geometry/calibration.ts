/** Two-point background calibration + the px↔world affine transform. The
 *  operator clicks two points on the trace image and states their real
 *  distance; the image rescales about the measured feature (not its corner),
 *  so what was just measured stays put on screen. */

import type { BackgroundImage, Vec2 } from "../types";

const EPS = 1e-9;

const rotate = (v: Vec2, deg: number): Vec2 => {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return [v[0] * cos - v[1] * sin, v[0] * sin + v[1] * cos];
};

/** Scale from two image-pixel points and their real-world distance; `null`
 *  when the points coincide or the distance is not a positive number. */
export const metresPerPixel = (aPx: Vec2, bPx: Vec2, distanceM: number): number | null => {
    const px = Math.hypot(bPx[0] - aPx[0], bPx[1] - aPx[1]);
    if (px < EPS || !(distanceM > 0) || !Number.isFinite(distanceM)) return null;
    return distanceM / px;
};

/** px↔world affine for rendering, hit-testing and converting calibration
 *  clicks (made in world space) back to image pixels. `fallbackMetresPerPixel`
 *  is the display scale used while the image is uncalibrated. */
export const backgroundToWorld = (bg: BackgroundImage, fallbackMetresPerPixel: number) => {
    const scale = bg.metresPerPixel ?? fallbackMetresPerPixel;
    return {
        metresPerPixel: scale,
        toWorld: (p: Vec2): Vec2 => {
            const r = rotate([p[0] * scale, p[1] * scale], bg.rotationDeg);
            return [bg.origin[0] + r[0], bg.origin[1] + r[1]];
        },
        toImage: (p: Vec2): Vec2 => {
            const local = rotate([p[0] - bg.origin[0], p[1] - bg.origin[1]], -bg.rotationDeg);
            return [local[0] / scale, local[1] / scale];
        }
    };
};

/**
 * Apply a two-point calibration. Returns a background with the new
 * `metresPerPixel` and an `origin` recomputed so the WORLD position of the
 * measured segment's midpoint is unchanged — the image rescales around the
 * feature the operator just measured instead of jumping around pixel (0,0).
 * Returns `null` for degenerate input (coincident points, distance ≤ 0).
 */
export const applyCalibration = (
    bg: BackgroundImage,
    aPx: Vec2,
    bPx: Vec2,
    distanceM: number,
    fallbackMetresPerPixel: number
): BackgroundImage | null => {
    const next = metresPerPixel(aPx, bPx, distanceM);
    if (next === null) return null;
    const previous = bg.metresPerPixel ?? fallbackMetresPerPixel;
    const midPx: Vec2 = [(aPx[0] + bPx[0]) / 2, (aPx[1] + bPx[1]) / 2];
    const shift = rotate(
        [midPx[0] * (previous - next), midPx[1] * (previous - next)],
        bg.rotationDeg
    );
    return {
        ...bg,
        metresPerPixel: next,
        origin: [bg.origin[0] + shift[0], bg.origin[1] + shift[1]]
    };
};
