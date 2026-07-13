/**
 * Non-destructive edit data model for the {@link ImageEditor} (#157 et al.).
 *
 * These types are the editor's OWN canonical model — deliberately framework-free
 * and app-free so the component stays portable. They are structurally identical
 * to a typical backend/OpenAPI representation, so a consumer can pass its API
 * `ImageEdits` straight in (and persist what comes back) without any mapping.
 *
 * All coordinates are NORMALISED to the image: `x`/`y`/`w`/`h` and pivot/target/
 * source are fractions in `[0, 1]`; brush/heal `radius` is a fraction of the image
 * WIDTH (so a circular brush stays circular regardless of aspect).
 */

/** A rotation pivot in normalised `[0, 1]` image coordinates. */
export interface RegionPivot {
    x: number;
    y: number;
}

/** Tone-curve control points per channel. Each point is `[x, y]` in `[0, 1]`;
 *  the `rgb` composite curve is applied first, then per-channel `r`/`g`/`b`. */
export interface CurvesValue {
    rgb?: number[][];
    r?: number[][];
    g?: number[][];
    b?: number[][];
}

/** Crop rectangle in normalised coordinates. When `rotation_deg` is set the crop
 *  is an ORIENTED rectangle rotated clockwise about `pivot` (or its own centre). */
export interface CropRect {
    x: number;
    y: number;
    w: number;
    h: number;
    rotation_deg?: number | null;
    pivot?: RegionPivot | null;
}

/** A rectangular region to censor. `kind` is `"black"` (solid fill) or `"blur"`.
 *  When `rotation_deg` is set the rectangle is an oriented box about `pivot`. */
export interface CensorRegion {
    x: number;
    y: number;
    w: number;
    h: number;
    kind: string;
    rotation_deg?: number | null;
    pivot?: RegionPivot | null;
    /** Blur strength in `[0, 1]` for `kind = "blur"`. */
    blur_strength?: number | null;
}

/** A soft-edged freehand censor stroke: a round brush swept along `points`. */
export interface BrushStroke {
    /** Path points in normalised `[0, 1]` image coordinates. */
    points: number[][];
    /** Radius as a fraction of the image WIDTH. */
    radius: number;
    /** Soft-edge fraction of the radius, in `[0, 1]` (0 = hard edge). */
    feather?: number;
    /** `"black"` (solid fill) or `"blur"`. */
    kind: string;
    /** Blur strength in `[0, 1]` for `kind = "blur"`. */
    blur_strength?: number | null;
}

/** A Lightroom-style spot-removal / heal patch (#157). */
export interface HealSpot {
    /** Centre of the spot to remove, normalised `[0, 1]`. */
    target: number[];
    /** Centre of the clean source patch to sample, normalised `[0, 1]`. */
    source: number[];
    /** Radius as a fraction of the image WIDTH. */
    radius: number;
    /** Soft-edge fraction of the radius, in `[0, 1]` (0 = hard edge). */
    feather?: number;
    /** `"heal"` (seamless, default) or `"clone"` (direct copy). */
    kind?: string;
}

/**
 * The full non-destructive edit stack. Every field is optional; absent = no-op.
 * `censor_regions` is intentionally nullable to distinguish "never overridden"
 * (`undefined`/`null`) from "user cleared every region" (`[]`).
 */
export interface ImageEdits {
    rotation_deg?: number | null;
    crop?: CropRect | null;
    exposure?: number | null;
    contrast?: number | null;
    saturation?: number | null;
    curves?: CurvesValue | null;
    censor_regions?: CensorRegion[] | null;
    brush_strokes?: BrushStroke[];
    heal_spots?: HealSpot[];
}
