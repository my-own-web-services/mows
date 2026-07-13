/**
 * Canonical CLIENT-SIDE renderer for the non-destructive image editor (#107).
 *
 * This bakes the FULL edit stack into a finished image entirely in the browser
 * (canvas → exported file), with NO backend involvement — making the editor
 * backend-independent and portable (extractable into the MOWS component library).
 *
 * The operation order mirrors the Rust `edit-engine::apply_edits` EXACTLY so the
 * exported file is identical to what the publish pipeline produces:
 *   1. exposure / contrast / saturation
 *   2. curves (composite RGB then per-channel)
 *   3. heal_spots, censor_regions, brush_strokes — the SPATIAL retouch/censor ops,
 *      applied in FULL-IMAGE (un-rotated) coordinates
 *   4. rotation_deg — clockwise rotation about the centre (black-filled corners)
 *   5. crop (applied LAST)
 *
 * Rotation runs AFTER the pixel ops (not before) so it matches the live preview,
 * which bakes every pixel op into the un-rotated canvas and then CSS-rotates the
 * wrapper: a censor/heal placed at full-image coordinates therefore rotates WITH
 * the image and stays on its feature under straighten (#182). Tonal/curves are
 * per-pixel and rotation-invariant for the visible image, so their result is
 * unchanged by the reorder — only the SPATIAL ops move to the correct frame.
 *
 * The per-pixel maths is shared with the live preview via `imageEditHelpers`, so
 * the preview and the exported master never drift.
 */
import {
    type BrushStrokeData,
    type HealSpotData,
    type OrientedCensor,
    applyAdjustmentsToImageData,
    applyBrushStroke,
    applyCensorRegion,
    applyHealSpot,
} from "./imageEditHelpers";
import { applyColorCurvesToImageData, type ColorCurvesValue } from "../colorCurves/applyCurves";
import type { CropRect } from "./types";

/** Delay before revoking a download's object URL. Revoking synchronously after the
 *  anchor click can abort the download in some browsers before it has started, so
 *  we defer; the blob is tiny relative to the image and freed once it is safely
 *  underway. */
const OBJECT_URL_REVOKE_DELAY_MS = 10_000;

/** An oriented crop rectangle (#120): the canonical {@link CropRect} from `./types`. */
export type RenderCrop = CropRect;

/** The subset of the API `ImageEdits` the renderer consumes (structural). */
export interface RenderEdits {
    rotation_deg?: number | null;
    crop?: RenderCrop | null;
    exposure?: number | null;
    contrast?: number | null;
    saturation?: number | null;
    curves?: ColorCurvesValue | null;
    censor_regions?: OrientedCensor[] | null;
    brush_strokes?: BrushStrokeData[] | null;
    heal_spots?: HealSpotData[] | null;
}

/** Anything we can draw from at native resolution. */
export type RenderSource = HTMLImageElement | HTMLCanvasElement | ImageData;

const makeCanvas = (w: number, h: number): HTMLCanvasElement => {
    const c = document.createElement(`canvas`);
    c.width = w;
    c.height = h;
    return c;
}

const sourceToCanvas = (src: RenderSource): HTMLCanvasElement => {
    if (src instanceof HTMLCanvasElement) return src;
    if (typeof ImageData !== `undefined` && src instanceof ImageData) {
        const c = makeCanvas(src.width, src.height);
        c.getContext(`2d`)!.putImageData(src, 0, 0);
        return c;
    }
    const img = src as HTMLImageElement;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const c = makeCanvas(w, h);
    c.getContext(`2d`)!.drawImage(img, 0, 0);
    return c;
}

/**
 * Render the full edit stack to a finished canvas (#107). Pure with respect to
 * its inputs (never mutates the source).
 */
export const renderEditedCanvas = (source: RenderSource, edits: RenderEdits): HTMLCanvasElement => {
    const base = sourceToCanvas(source);
    const W = base.width;
    const H = base.height;

    // ── 1–3. ALL pixel ops on the UN-ROTATED full image — tonal, curves, then the
    // SPATIAL retouch/censor ops in full-image coordinates. This mirrors the live
    // preview (which bakes these into the un-rotated canvas and CSS-rotates the
    // wrapper), so a censor/heal stays on its feature under straighten (#182). ──
    const work = makeCanvas(W, H);
    const wctx = work.getContext(`2d`, { willReadFrequently: true })!;
    wctx.drawImage(base, 0, 0);
    const data = wctx.getImageData(0, 0, W, H);
    applyAdjustmentsToImageData(data, edits.exposure ?? 0, edits.contrast ?? 0, edits.saturation ?? 0);
    if (edits.curves) applyColorCurvesToImageData(data, edits.curves);
    // Heal/spot removal is a retouch applied BEFORE censoring (mirrors Rust #157).
    for (const spot of edits.heal_spots ?? []) applyHealSpot(data, spot);
    for (const region of edits.censor_regions ?? []) applyCensorRegion(data, region);
    for (const stroke of edits.brush_strokes ?? []) applyBrushStroke(data, stroke);
    wctx.putImageData(data, 0, 0);

    // ── 4. Rotation — clockwise about centre, black-filled corners (matches Rust). ──
    let stage: HTMLCanvasElement = work;
    const deg = edits.rotation_deg ?? 0;
    if (Math.abs(deg) > 1e-6) {
        const rot = makeCanvas(W, H);
        const rctx = rot.getContext(`2d`)!;
        rctx.fillStyle = `#000`;
        rctx.fillRect(0, 0, W, H);
        rctx.translate(W / 2, H / 2);
        rctx.rotate((deg * Math.PI) / 180);
        rctx.translate(-W / 2, -H / 2);
        rctx.drawImage(work, 0, 0);
        stage = rot;
    }

    // ── 5. Crop LAST — select the final (possibly oriented) sub-rectangle. ──
    return cropToCanvas(stage, edits.crop);
}

/** True when the crop is (numerically) the whole image. */
const isFullCropRect = (c: RenderCrop | null | undefined): boolean => {
    if (!c) return true;
    return (
        c.x <= 1e-6 &&
        c.y <= 1e-6 &&
        c.w >= 1 - 1e-6 &&
        c.h >= 1 - 1e-6 &&
        !c.rotation_deg
    );
}

/**
 * Crop `source` to the (possibly oriented) crop rectangle (#110/#120). For a
 * plain crop this is a sub-rectangle; with `rotation_deg` it extracts the
 * oriented rectangle's content axis-aligned via a canvas transform that mirrors
 * the Rust `edits.rs::oriented_crop` (clockwise rotation about the pivot).
 */
export const cropToCanvas = (source: HTMLCanvasElement, crop: RenderCrop | null | undefined): HTMLCanvasElement => {
    if (isFullCropRect(crop) || !crop) return source;
    const W = source.width;
    const H = source.height;
    const rot = crop.rotation_deg ?? 0;

    if (Math.abs(rot) < 1e-6) {
        const cx = Math.max(0, Math.round(crop.x * W));
        const cy = Math.max(0, Math.round(crop.y * H));
        const cw = Math.min(W - cx, Math.round(crop.w * W));
        const ch = Math.min(H - cy, Math.round(crop.h * H));
        if (cw <= 0 || ch <= 0) return source;
        const out = makeCanvas(cw, ch);
        out.getContext(`2d`)!.drawImage(source, cx, cy, cw, ch, 0, 0, cw, ch);
        return out;
    }

    // Oriented crop. Output size = the un-rotated rect's pixel size.
    const cw = Math.max(1, Math.round(crop.w * W));
    const ch = Math.max(1, Math.round(crop.h * H));
    const rx0 = crop.x * W;
    const ry0 = crop.y * H;
    const px = (crop.pivot ? crop.pivot.x : crop.x + crop.w / 2) * W;
    const py = (crop.pivot ? crop.pivot.y : crop.y + crop.h / 2) * H;
    const t = (rot * Math.PI) / 180;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    // setTransform maps source→output: out = R(-θ)(src - pivot) + pivot - (rx0,ry0).
    // R(-θ) = [[cos, sin], [-sin, cos]] (clockwise θ). a=cos,b=-sin,c=sin,d=cos.
    const e = px - (cos * px + sin * py) - rx0;
    const f = py - (-sin * px + cos * py) - ry0;
    const out = makeCanvas(cw, ch);
    const ctx = out.getContext(`2d`)!;
    ctx.imageSmoothingEnabled = true;
    ctx.setTransform(cos, -sin, sin, cos, e, f);
    ctx.drawImage(source, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return out;
}

/** Render the edited image to a Blob (default PNG) entirely client-side (#107). */
export const renderEditedBlob = (
    source: RenderSource,
    edits: RenderEdits,
    type = `image/png`,
    quality?: number,
): Promise<Blob> => {
    const canvas = renderEditedCanvas(source, edits);
    return new Promise((resolve, reject) => {
        canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error(`canvas.toBlob returned null`))),
            type,
            quality,
        );
    });
}

/** Trigger a browser download of the edited image, rendered client-side (#107). */
export const downloadEditedImage = async (
    source: RenderSource,
    edits: RenderEdits,
    filename: string,
    type = `image/png`,
    quality?: number,
): Promise<void> => {
    const blob = await renderEditedBlob(source, edits, type, quality);
    const url = URL.createObjectURL(blob);
    const a = document.createElement(`a`);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_REVOKE_DELAY_MS);
}
