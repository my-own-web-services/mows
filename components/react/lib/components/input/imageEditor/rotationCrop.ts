/**
 * Rotation ⇄ crop reconciliation for the straighten tool (#89/#110).
 *
 * When the user rotates a level image, the Rust pipeline fills the exposed corners
 * with black, so the editor auto-generates a centred cover crop that hides those
 * wedges (exactly Lightroom's straighten). The naive implementation recomputed that
 * cover crop UNCONDITIONALLY on every rotation change — silently replacing a crop the
 * user had drawn by hand, and deleting it entirely when the angle returned to 0. That
 * is data loss of user work.
 *
 * This pure resolver preserves an existing USER crop across rotation changes: it only
 * owns (and may replace/clear) a crop it generated itself. A crop the user drew is
 * intersected with the new cover rect rather than overwritten, and is never nulled out
 * when the angle returns to 0.
 */
import type { CropRect } from "./types";

/** Smallest allowed crop extent (normalised) — mirrors `cropFrame.CROP_MIN`. */
const CROP_MIN = 0.05;

const approxEqual = (a: CropRect, b: CropRect): boolean =>
    Math.abs(a.x - b.x) < 1e-4 &&
    Math.abs(a.y - b.y) < 1e-4 &&
    Math.abs(a.w - b.w) < 1e-4 &&
    Math.abs(a.h - b.h) < 1e-4;

/** True when the crop is (numerically) the whole image with no rotation. */
const isFullAxisAligned = (c: CropRect): boolean =>
    !c.rotation_deg &&
    c.x <= 1e-6 &&
    c.y <= 1e-6 &&
    c.w >= 1 - 1e-6 &&
    c.h >= 1 - 1e-6;

/** Clamp an axis-aligned crop so it stays fully inside `bounds` (never below the min). */
export const clampCropWithin = (c: CropRect, bounds: CropRect): CropRect => {
    const bx2 = bounds.x + bounds.w;
    const by2 = bounds.y + bounds.h;
    let x = Math.max(bounds.x, Math.min(c.x, bx2 - CROP_MIN));
    let y = Math.max(bounds.y, Math.min(c.y, by2 - CROP_MIN));
    const w = Math.max(CROP_MIN, Math.min(c.w, bx2 - x));
    const h = Math.max(CROP_MIN, Math.min(c.h, by2 - y));
    // Re-pull the origin in if the clamped size pushed the far edge past bounds.
    x = Math.min(x, bx2 - w);
    y = Math.min(y, by2 - h);
    return { ...c, x, y, w, h };
};

export interface RotationCropInput {
    /** The crop currently on the edit stack (may be user-drawn or auto-generated). */
    prevCrop: CropRect | null | undefined;
    /** The auto cover crop this resolver last generated, or `null` if none. */
    lastAutoCrop: CropRect | null;
    /** The requested rotation angle in degrees. */
    deg: number;
    /** The centred cover crop that hides the black wedges for `deg`, or `null` when
     *  `deg === 0` or the image dimensions are unknown. */
    coverRect: CropRect | null;
}

export interface RotationCropResult {
    /** The crop to store on the edit stack (`null` = no crop). */
    crop: CropRect | null;
    /** The value to remember as `lastAutoCrop` for the next call. */
    autoCrop: CropRect | null;
}

/**
 * Decide the crop after a rotation change, preserving a user-drawn crop.
 *
 * - No crop / full crop / a crop we generated → own it: set (or clear) the auto cover crop.
 * - A crop the user drew → keep it, intersected with the cover rect; never delete it.
 */
export const resolveRotationCrop = ({
    prevCrop,
    lastAutoCrop,
    deg,
    coverRect,
}: RotationCropInput): RotationCropResult => {
    const prev = prevCrop ?? null;
    const isAuto =
        prev != null && lastAutoCrop != null && approxEqual(prev, lastAutoCrop);
    const hasUserCrop = prev != null && !isAuto && !isFullAxisAligned(prev);

    if (!deg || !coverRect) {
        // Rotation cleared: keep a user crop, drop an auto crop.
        return { crop: hasUserCrop ? prev : null, autoCrop: null };
    }

    if (hasUserCrop) {
        // A rotated user crop can't be safely intersected as an axis-aligned box, so
        // preserve it verbatim; an axis-aligned user crop is clamped into the cover rect.
        const kept = prev!.rotation_deg ? prev! : clampCropWithin(prev!, coverRect);
        return { crop: kept, autoCrop: null };
    }

    return { crop: coverRect, autoCrop: coverRect };
};
