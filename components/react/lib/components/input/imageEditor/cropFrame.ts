/**
 * Crop-frame geometry (#110) — a Lightroom-style crop rectangle in normalised
 * [0, 1] image coordinates. The frame is ALWAYS kept inside the image bounds,
 * supports corner + side resize and move, and can be locked to an aspect ratio.
 *
 * Aspect ratios are given in PIXEL (visual) terms (e.g. 16:9). Because the crop
 * is stored normalised, a visual ratio `A = W/H` maps to a normalised
 * width/height ratio of `A · (imageHeight / imageWidth)` — see {@link ratioToNorm}.
 *
 * Pure + framework-free so it is unit-testable and reusable.
 */

export interface CropRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export type CropHandle = `nw` | `ne` | `se` | `sw` | `n` | `e` | `s` | `w`;

export const CROP_HANDLES: CropHandle[] = [`nw`, `ne`, `se`, `sw`, `n`, `e`, `s`, `w`];

/** Smallest allowed crop extent (normalised). */
export const CROP_MIN = 0.05;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Convert a visual W:H ratio to the normalised width/height ratio for `dims`. */
export const ratioToNorm = (rw: number, rh: number, dims: { w: number; h: number }): number => {
    if (rw <= 0 || rh <= 0 || dims.w <= 0 || dims.h <= 0) return 1;
    return (rw / rh) * (dims.h / dims.w);
}

/** Clamp a crop so it stays fully inside the image, never below the min size. */
export const clampCrop = (c: CropRect): CropRect => {
    const w = Math.min(1, Math.max(CROP_MIN, c.w));
    const h = Math.min(1, Math.max(CROP_MIN, c.h));
    const x = clamp01(Math.min(c.x, 1 - w));
    const y = clamp01(Math.min(c.y, 1 - h));
    return { x: Math.max(0, x), y: Math.max(0, y), w, h };
}

/** The full-image crop (identity). */
export const fullCrop = (): CropRect => {
    return { x: 0, y: 0, w: 1, h: 1 };
}

/** True when the crop is (numerically) the whole image. */
export const isFullCrop = (c: CropRect | null | undefined): boolean => {
    if (!c) return true;
    return c.x <= 1e-6 && c.y <= 1e-6 && c.w >= 1 - 1e-6 && c.h >= 1 - 1e-6;
}

/** Reshape a crop to a normalised ratio, centred on its current centre, fit to bounds. */
export const aspectCrop = (c: CropRect, ratioNorm: number): CropRect => {
    const cx = c.x + c.w / 2;
    const cy = c.y + c.h / 2;
    // Start from the current width, derive height; shrink if it would exceed the
    // current height, so the reshaped crop stays within roughly the same area.
    let w = c.w;
    let h = w / ratioNorm;
    if (h > c.h) {
        h = c.h;
        w = h * ratioNorm;
    }
    // Don't exceed the image.
    if (w > 1) {
        w = 1;
        h = w / ratioNorm;
    }
    if (h > 1) {
        h = 1;
        w = h * ratioNorm;
    }
    return clampCrop({ x: cx - w / 2, y: cy - h / 2, w, h });
}

const enforceAspect = (nb: CropRect, handle: CropHandle, ratioNorm: number): CropRect => {
    const isCorner = handle.length === 2;
    if (isCorner) {
        const west = handle.includes(`w`);
        const north = handle.includes(`n`);
        // The opposite corner stays fixed.
        const anchorX = west ? nb.x + nb.w : nb.x;
        const anchorY = north ? nb.y + nb.h : nb.y;
        const w = nb.w;
        const h = w / ratioNorm;
        const x = west ? anchorX - w : anchorX;
        const y = north ? anchorY - h : anchorY;
        return { x, y, w, h };
    }
    if (handle === `e` || handle === `w`) {
        // Width driven; height follows, centred on the current vertical centre.
        const w = nb.w;
        const h = w / ratioNorm;
        const cy = nb.y + nb.h / 2;
        return { x: nb.x, y: cy - h / 2, w, h };
    }
    // North/south: height driven; width follows, centred horizontally.
    const h = nb.h;
    const w = h * ratioNorm;
    const cx = nb.x + nb.w / 2;
    return { x: cx - w / 2, y: nb.y, w, h };
}

/**
 * Resize a crop by dragging `handle` to `pointer` (normalised, clamped to the
 * image). The opposite edge/corner stays fixed; with `ratioNorm` the aspect is
 * preserved. The result is always clamped inside the image.
 */
export const resizeCrop = (
    c: CropRect,
    handle: CropHandle,
    pointer: { x: number; y: number },
    ratioNorm: number | null,
): CropRect => {
    const px = clamp01(pointer.x);
    const py = clamp01(pointer.y);
    let left = c.x;
    let top = c.y;
    let right = c.x + c.w;
    let bottom = c.y + c.h;

    if (handle.includes(`e`)) right = Math.max(left + CROP_MIN, px);
    if (handle.includes(`w`)) left = Math.min(right - CROP_MIN, px);
    if (handle.includes(`s`)) bottom = Math.max(top + CROP_MIN, py);
    if (handle.includes(`n`)) top = Math.min(bottom - CROP_MIN, py);

    let nb: CropRect = { x: left, y: top, w: right - left, h: bottom - top };
    if (ratioNorm) nb = enforceAspect(nb, handle, ratioNorm);
    return clampCrop(nb);
}

/** Translate a crop, keeping it fully inside the image (size preserved). */
export const moveCrop = (c: CropRect, dx: number, dy: number): CropRect => {
    return {
        x: clamp01(Math.min(Math.max(0, c.x + dx), 1 - c.w)),
        y: clamp01(Math.min(Math.max(0, c.y + dy), 1 - c.h)),
        w: c.w,
        h: c.h,
    };
}

/** Which handle (if any) a normalised pointer is on; else "body" inside, else null. */
export const cropHitTest = (
    c: CropRect,
    p: { x: number; y: number },
    dims: { w: number; h: number },
    tolPx: number,
): CropHandle | `body` | null => {
    const tx = tolPx / dims.w;
    const ty = tolPx / dims.h;
    const onLeft = Math.abs(p.x - c.x) <= tx;
    const onRight = Math.abs(p.x - (c.x + c.w)) <= tx;
    const onTop = Math.abs(p.y - c.y) <= ty;
    const onBottom = Math.abs(p.y - (c.y + c.h)) <= ty;
    const inX = p.x >= c.x - tx && p.x <= c.x + c.w + tx;
    const inY = p.y >= c.y - ty && p.y <= c.y + c.h + ty;

    if (onTop && onLeft) return `nw`;
    if (onTop && onRight) return `ne`;
    if (onBottom && onRight) return `se`;
    if (onBottom && onLeft) return `sw`;
    if (onTop && inX) return `n`;
    if (onBottom && inX) return `s`;
    if (onLeft && inY) return `w`;
    if (onRight && inY) return `e`;
    if (p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h) return `body`;
    return null;
}

/** CSS cursor for a crop handle / zone. */
export const cropCursor = (h: CropHandle | `body` | null): string => {
    switch (h) {
        case `nw`:
        case `se`:
            return `nwse-resize`;
        case `ne`:
        case `sw`:
            return `nesw-resize`;
        case `n`:
        case `s`:
            return `ns-resize`;
        case `e`:
        case `w`:
            return `ew-resize`;
        case `body`:
            return `move`;
        default:
            return `crosshair`;
    }
}

/** Common Lightroom aspect presets (visual W:H). `null` ratio = free. */
export interface AspectPreset {
    label: string;
    w: number | null;
    h: number | null;
}

export const ASPECT_PRESETS: AspectPreset[] = [
    { label: `Original`, w: 0, h: 0 }, // 0/0 sentinel → image's own ratio
    { label: `Free`, w: null, h: null },
    { label: `1:1`, w: 1, h: 1 },
    { label: `3:2`, w: 3, h: 2 },
    { label: `2:3`, w: 2, h: 3 },
    { label: `4:3`, w: 4, h: 3 },
    { label: `3:4`, w: 3, h: 4 },
    { label: `16:9`, w: 16, h: 9 },
    { label: `9:16`, w: 9, h: 16 },
    { label: `5:4`, w: 5, h: 4 },
    { label: `7:5`, w: 7, h: 5 },
    { label: `21:9`, w: 21, h: 9 },
];
