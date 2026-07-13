/**
 * Live-preview resolution policy (performance).
 *
 * The on-screen editor canvas is a PREVIEW only: export (`renderEditedCanvas` in
 * `renderEdits.ts`) re-renders from the full-resolution source, so the per-frame edit
 * bake never needs the full image. On a 42 MP photo, baking exposure / censor / brush
 * every animation frame over all 42 M pixels is the editing bottleneck. Instead we bake
 * a display-resolution copy of the source: at fit-zoom ~2048 px on the long edge
 * (≈ 2.8 MP for 3:2 → ~15× fewer pixels), scaling up in discrete tiers as the user zooms
 * in so a magnified view stays sharp. Once a tier reaches the source resolution we use
 * the source itself — pixel-identical to before.
 *
 * Every edit helper is normalised (`region.x * W`, `stroke.radius * W`, …), so a smaller
 * buffer is geometrically transparent; only the sample count drops. This module owns
 * WHICH resolution to bake; it never touches the export path.
 */

/** The preview long-edge at fit-zoom (zoom ≤ 1). */
export const PREVIEW_BASE_EDGE = 2048;

/**
 * The preview long-edge to bake for the current zoom, clamped to the source so we never
 * upscale (which would only cost memory, not add detail). Discrete ×1/×2/×4/×8 tiers keep
 * rebuilds rare and memory predictable while keeping a zoomed-in view sharp.
 */
export const previewEdgeForZoom = (sourceLongEdge: number, zoom: number): number => {
    const tier = zoom <= 1 ? 1 : zoom <= 2 ? 2 : zoom <= 4 ? 4 : 8;
    return Math.min(sourceLongEdge, PREVIEW_BASE_EDGE * tier);
};

/**
 * Downscale `full` so its longest edge is ≤ `maxEdge` (high-quality bilinear), preserving
 * aspect. Returns the SAME ImageData when it already fits (no copy), so callers can compare
 * by reference and skip work. Used ONLY for the on-screen preview — export always
 * re-renders from the full-resolution source, so this never affects output.
 */
export const derivePreviewSource = (full: ImageData, maxEdge: number): ImageData => {
    const longEdge = Math.max(full.width, full.height);
    if (longEdge <= maxEdge) return full;
    const scale = maxEdge / longEdge;
    const w = Math.max(1, Math.round(full.width * scale));
    const h = Math.max(1, Math.round(full.height * scale));
    const srcCanvas = document.createElement(`canvas`);
    srcCanvas.width = full.width;
    srcCanvas.height = full.height;
    const sctx = srcCanvas.getContext(`2d`, { willReadFrequently: true });
    if (!sctx) return full;
    sctx.putImageData(full, 0, 0);
    const dstCanvas = document.createElement(`canvas`);
    dstCanvas.width = w;
    dstCanvas.height = h;
    const dctx = dstCanvas.getContext(`2d`, { willReadFrequently: true });
    if (!dctx) return full;
    dctx.imageSmoothingEnabled = true;
    dctx.imageSmoothingQuality = `high`;
    dctx.drawImage(srcCanvas, 0, 0, w, h);
    return dctx.getImageData(0, 0, w, h);
};
