/**
 * Pure pixel-math helpers for the non-destructive image editor.
 * These formulas mirror the Rust `crates/pipeline/src/edits.rs` exactly
 * (same order, same clamping) so the canvas preview is WYSIWYG.
 *
 * All operations work on normalised 0..1 floats; the ImageData helpers
 * operate on 0..255 uint8 buffers and convert internally.
 */
import type { BrushStroke, CensorRegion, HealSpot } from "./types";

/** Maximum brush-stroke path points the renderer will process. A real freehand
 *  stroke has at most a few hundred points (one per pointer-move); this caps the
 *  O(points × pixels) blend so adversarial edit data cannot freeze a viewer (#157). */
export const MAX_STROKE_POINTS = 10_000;

/** The minimal RGBA pixel buffer the in-place blur operates on. A real `ImageData`
 *  satisfies it; using a structural type lets helpers build a working copy without
 *  the DOM `ImageData` constructor (unavailable in the node test env). */
interface PixelBuffer {
    data: Uint8ClampedArray;
    width: number;
    height: number;
}

/** Clamp a value to [0, 1]. */
const clamp01 = (v: number): number => {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Apply exposure, contrast and saturation to a single pixel (r,g,b in 0..1).
 * Formulas mirror the Rust `apply_adjustments` function exactly:
 *
 *   exposure:   v' = v * (1 + e)
 *   contrast:   v' = (v - 0.5) * (1 + c) + 0.5
 *   saturation: v' = gray + (v - gray) * (1 + s),
 *               gray = 0.299·r + 0.587·g + 0.114·b  (Rec. 601 luma)
 *
 * Each step is clamped to [0, 1] before the next.
 */
export const applyToneAdjustments = (
    r: number,
    g: number,
    b: number,
    exposure: number,
    contrast: number,
    saturation: number,
): [number, number, number] => {
    // 1. Exposure
    let nr = clamp01(r * (1 + exposure));
    let ng = clamp01(g * (1 + exposure));
    let nb = clamp01(b * (1 + exposure));

    // 2. Contrast
    nr = clamp01((nr - 0.5) * (1 + contrast) + 0.5);
    ng = clamp01((ng - 0.5) * (1 + contrast) + 0.5);
    nb = clamp01((nb - 0.5) * (1 + contrast) + 0.5);

    // 3. Saturation
    const gray = 0.299 * nr + 0.587 * ng + 0.114 * nb;
    nr = clamp01(gray + (nr - gray) * (1 + saturation));
    ng = clamp01(gray + (ng - gray) * (1 + saturation));
    nb = clamp01(gray + (nb - gray) * (1 + saturation));

    return [nr, ng, nb];
}

/**
 * Apply exposure, contrast and saturation to every pixel of an ImageData
 * buffer *in place*. Alpha channel is left untouched.
 */
export const applyAdjustmentsToImageData = (
    imageData: ImageData,
    exposure: number,
    contrast: number,
    saturation: number,
): void => {
    // Skip the loop entirely when all adjustments are zero.
    if (exposure === 0 && contrast === 0 && saturation === 0) return;

    const d = imageData.data;
    for (let i = 0; i < d.length; i += 4) {
        const [nr, ng, nb] = applyToneAdjustments(
            d[i] / 255,
            d[i + 1] / 255,
            d[i + 2] / 255,
            exposure,
            contrast,
            saturation,
        );
        d[i] = Math.round(nr * 255);
        d[i + 1] = Math.round(ng * 255);
        d[i + 2] = Math.round(nb * 255);
    }
}

// ---------------------------------------------------------------------------
// Rotation / straighten helpers (#89)
// ---------------------------------------------------------------------------

/**
 * Uniform scale so a `w`×`h` image rotated by `deg` still fully COVERS a
 * `w`×`h` frame — i.e. the auto-crop factor Lightroom applies on straighten so
 * the rotated image leaves no empty corners. Returns 1 at deg = 0.
 */
export const coverScaleForRotation = (w: number, h: number, deg: number): number => {
    if (!deg || w <= 0 || h <= 0) return 1;
    const a = (Math.abs(deg) * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    return Math.max((w * cos + h * sin) / w, (w * sin + h * cos) / h);
}

/**
 * Estimate the rotation (in degrees, CSS `rotate()` convention) that best
 * levels an image — Lightroom's "Auto" straighten. Works by building a
 * magnitude-weighted histogram of Sobel gradient orientations folded into
 * (−45°, 45°]: a scene tilted by `t` makes both its horizontal and vertical
 * edges deviate by `t` from the axes, so the histogram peak is the tilt. The
 * correction returned is `-t`, clamped to ±15° (Lightroom's auto limit).
 *
 * Returns 0 when the image has no dominant linear structure to lock onto.
 */
export const computeAutoStraightenAngle = (img: ImageData): number => {
    const { width: w, height: h, data: d } = img;
    if (w < 8 || h < 8) return 0;

    // Cap the work: sample at a stride that keeps ~≤120k probes on big images.
    const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 120_000)));
    const lum = (x: number, y: number): number => {
        const i = (y * w + x) * 4;
        return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    };

    const BIN = 0.5; // degrees per bin
    const BINS = Math.round(90 / BIN); // covers (−45, 45]
    const hist = new Float64Array(BINS);
    const MAG_MIN = 32; // ignore weak/flat gradients (0..255 scale)

    for (let y = step; y < h - step; y += step) {
        for (let x = step; x < w - step; x += step) {
            // Sobel 3×3
            const gx =
                lum(x + 1, y - 1) + 2 * lum(x + 1, y) + lum(x + 1, y + 1) -
                (lum(x - 1, y - 1) + 2 * lum(x - 1, y) + lum(x - 1, y + 1));
            const gy =
                lum(x - 1, y + 1) + 2 * lum(x, y + 1) + lum(x + 1, y + 1) -
                (lum(x - 1, y - 1) + 2 * lum(x, y - 1) + lum(x + 1, y - 1));
            const mag = Math.hypot(gx, gy);
            if (mag < MAG_MIN) continue;

            // Gradient angle, folded into (−45, 45].
            let dev = (Math.atan2(gy, gx) * 180) / Math.PI;
            dev = ((dev % 90) + 90) % 90; // → [0, 90)
            if (dev > 45) dev -= 90; // → (−45, 45]
            let bin = Math.floor((dev + 45) / BIN);
            if (bin < 0) bin = 0;
            if (bin >= BINS) bin = BINS - 1;
            hist[bin] += mag;
        }
    }

    // Smooth (±1 bin) then find the peak.
    let peak = -1;
    let peakVal = 0;
    let total = 0;
    for (let i = 0; i < BINS; i++) {
        const s = (hist[i - 1] ?? 0) + hist[i] + (hist[i + 1] ?? 0);
        total += hist[i];
        if (s > peakVal) {
            peakVal = s;
            peak = i;
        }
    }
    if (peak < 0 || total <= 0) return 0;

    // Sub-bin refinement: magnitude-weighted mean over ±4 bins around the peak.
    let wsum = 0;
    let asum = 0;
    for (let i = Math.max(0, peak - 4); i <= Math.min(BINS - 1, peak + 4); i++) {
        const deg = (i + 0.5) * BIN - 45;
        wsum += hist[i];
        asum += hist[i] * deg;
    }
    const tilt = wsum > 0 ? asum / wsum : 0;

    // Correction levels the tilt; clamp to Lightroom's auto range.
    const corr = -tilt;
    return Math.max(-15, Math.min(15, Math.round(corr * 10) / 10));
}

/**
 * Fill a normalised rect [0,1] with solid black on an ImageData in place.
 * Out-of-bounds coords are clamped.
 */
export const fillBlackRect = (
    imageData: ImageData,
    nx: number,
    ny: number,
    nw: number,
    nh: number,
): void => {
    const { width, height, data } = imageData;
    const px = Math.max(0, Math.round(nx * width));
    const py = Math.max(0, Math.round(ny * height));
    const pw = Math.min(width - px, Math.round(nw * width));
    const ph = Math.min(height - py, Math.round(nh * height));

    for (let row = py; row < py + ph; row++) {
        for (let col = px; col < px + pw; col++) {
            const idx = (row * width + col) * 4;
            data[idx] = 0;
            data[idx + 1] = 0;
            data[idx + 2] = 0;
            // keep alpha
        }
    }
}

/** Box-blur passes (a 3-pass box blur approximates a Gaussian). */
const BLUR_PASSES = 3;

/**
 * Apply a box blur (3-pass separable, ≈ Gaussian) to a normalised rect on an
 * ImageData in place.
 *
 * The working buffer is PADDED with a margin of the REAL surrounding image pixels
 * (the blur's reach, ≈ radius × passes), so pixels near the rect edge are blurred
 * against the actual image around them — not against the rect's own clamped border.
 * Without that margin the box blur invented edge colours and left a hard seam where
 * the blur met the sharp surround (#154). Only the original rect is written back;
 * the margin is sampling-only. Mirrors `edits.rs::blur_region`.
 */
export const boxBlurRect = (
    imageData: PixelBuffer,
    nx: number,
    ny: number,
    nw: number,
    nh: number,
    radius = 8,
): void => {
    const { width, height, data } = imageData;
    const rx = Math.max(0, Math.round(nx * width));
    const ry = Math.max(0, Math.round(ny * height));
    const rw = Math.min(width - rx, Math.round(nw * width));
    const rh = Math.min(height - ry, Math.round(nh * height));
    if (rw <= 0 || rh <= 0) return;

    // Padded sampling region: rect + a margin of the blur's reach, clamped to image.
    const margin = Math.max(1, radius) * BLUR_PASSES;
    const bx = Math.max(0, rx - margin);
    const by = Math.max(0, ry - margin);
    const bxe = Math.min(width, rx + rw + margin);
    const bye = Math.min(height, ry + rh + margin);
    const bw = bxe - bx;
    const bh = bye - by;

    // Copy the padded region (rect + real surrounding margin) out of the image.
    const buf = new Uint8ClampedArray(bw * bh * 4);
    for (let row = 0; row < bh; row++) {
        for (let col = 0; col < bw; col++) {
            const srcIdx = ((by + row) * width + (bx + col)) * 4;
            const dstIdx = (row * bw + col) * 4;
            buf[dstIdx] = data[srcIdx];
            buf[dstIdx + 1] = data[srcIdx + 1];
            buf[dstIdx + 2] = data[srcIdx + 2];
            buf[dstIdx + 3] = data[srcIdx + 3];
        }
    }

    for (let pass = 0; pass < BLUR_PASSES; pass++) {
        boxBlurH(buf, bw, bh, radius);
        boxBlurV(buf, bw, bh, radius);
    }

    // Write back ONLY the original rect (the margin was sampling-only).
    const offX = rx - bx;
    const offY = ry - by;
    for (let row = 0; row < rh; row++) {
        for (let col = 0; col < rw; col++) {
            const srcIdx = ((offY + row) * bw + (offX + col)) * 4;
            const dstIdx = ((ry + row) * width + (rx + col)) * 4;
            data[dstIdx] = buf[srcIdx];
            data[dstIdx + 1] = buf[srcIdx + 1];
            data[dstIdx + 2] = buf[srcIdx + 2];
            // keep alpha
        }
    }
}

/**
 * An oriented censor region (#118): the axis-aligned rect `x/y/w/h` rotated
 * clockwise by `rotation_deg` about `pivot` (or its own centre). Field names
 * mirror the API `CensorRegion` so a region object can be passed straight in.
 */
/** @deprecated Use {@link CensorRegion} from `./types` — kept as a public alias. */
export type OrientedCensor = CensorRegion;

/** Adjustable blur strength (#121) — mirrors the Rust `edits.rs` mapping. */
export const BLUR_MAX_FRAC = 0.05;
export const BLUR_DEFAULT_STRENGTH = 0.35;

/** Map a blur strength in [0,1] to a pixel radius for an image of `imageWidth`. */
export const blurRadiusPx = (strength: number | null | undefined, imageWidth: number): number => {
    const s = Math.max(0, Math.min(1, strength ?? BLUR_DEFAULT_STRENGTH));
    return Math.max(1, Math.round(s * BLUR_MAX_FRAC * imageWidth));
}

/**
 * Censor one region on an ImageData in place — axis-aligned (fast path) or
 * rotated about a pivot. This mirrors the Rust `edits.rs::censor_one` algorithm
 * exactly (same screen-clockwise convention, same inverse-rotation membership
 * test) so the canvas preview is pixel-WYSIWYG with the published master.
 */
export const applyCensorRegion = (img: ImageData, region: OrientedCensor): void => {
    const deg = region.rotation_deg ?? 0;
    const blur = region.kind === `blur`;

    // Axis-aligned fast path — unchanged behaviour.
    if (Math.abs(deg) < 1e-6) {
        if (blur)
            boxBlurRect(
                img,
                region.x,
                region.y,
                region.w,
                region.h,
                blurRadiusPx(region.blur_strength, img.width),
            );
        else fillBlackRect(img, region.x, region.y, region.w, region.h);
        return;
    }

    const W = img.width;
    const H = img.height;
    const rx0 = region.x * W;
    const ry0 = region.y * H;
    const rx1 = (region.x + region.w) * W;
    const ry1 = (region.y + region.h) * H;
    if (rx1 - rx0 < 1 || ry1 - ry0 < 1) return;

    const pcx = (region.pivot ? region.pivot.x : region.x + region.w / 2) * W;
    const pcy = (region.pivot ? region.pivot.y : region.y + region.h / 2) * H;
    const t = (deg * Math.PI) / 180;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    // Forward (clockwise) and inverse rotation about the pivot, screen y-down.
    const rotX = (x: number, y: number) => pcx + (x - pcx) * cos - (y - pcy) * sin;
    const rotY = (x: number, y: number) => pcy + (x - pcx) * sin + (y - pcy) * cos;
    const invX = (x: number, y: number) => pcx + (x - pcx) * cos + (y - pcy) * sin;
    const invY = (x: number, y: number) => pcy - (x - pcx) * sin + (y - pcy) * cos;

    // Bounding box of the rotated rectangle, clamped to the image.
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [cx, cy] of [
        [rx0, ry0],
        [rx1, ry0],
        [rx1, ry1],
        [rx0, ry1],
    ] as const) {
        const wx = rotX(cx, cy);
        const wy = rotY(cx, cy);
        if (wx < minX) minX = wx;
        if (wy < minY) minY = wy;
        if (wx > maxX) maxX = wx;
        if (wy > maxY) maxY = wy;
    }
    const x0 = Math.max(0, Math.floor(minX));
    const y0 = Math.max(0, Math.floor(minY));
    const x1 = Math.min(W, Math.ceil(maxX));
    const y1 = Math.min(H, Math.ceil(maxY));
    if (x1 <= x0 || y1 <= y0) return;

    const inside = (cx: number, cy: number) => {
        const lx = invX(cx + 0.5, cy + 0.5);
        const ly = invY(cx + 0.5, cy + 0.5);
        return lx >= rx0 && lx <= rx1 && ly >= ry0 && ly <= ry1;
    };

    const d = img.data;
    if (blur) {
        // Blur the whole bounding box on a copy, then write back only the pixels
        // inside the rotated rectangle — preserving the oriented shape.
        const clone: PixelBuffer = {
            data: new Uint8ClampedArray(d),
            width: W,
            height: H,
        };
        boxBlurRect(
            clone,
            x0 / W,
            y0 / H,
            (x1 - x0) / W,
            (y1 - y0) / H,
            blurRadiusPx(region.blur_strength, W),
        );
        const cd = clone.data;
        for (let cy = y0; cy < y1; cy++) {
            for (let cx = x0; cx < x1; cx++) {
                if (!inside(cx, cy)) continue;
                const i = (cy * W + cx) * 4;
                d[i] = cd[i];
                d[i + 1] = cd[i + 1];
                d[i + 2] = cd[i + 2];
            }
        }
    } else {
        for (let cy = y0; cy < y1; cy++) {
            for (let cx = x0; cx < x1; cx++) {
                if (!inside(cx, cy)) continue;
                const i = (cy * W + cx) * 4;
                d[i] = 0;
                d[i + 1] = 0;
                d[i + 2] = 0;
            }
        }
    }
}

/**
 * A soft-edged freehand brush stroke (#106). Field names mirror the API
 * `BrushStroke` so a stroke object can be passed straight in.
 */
/** @deprecated Use {@link BrushStroke} from `./types` — kept as a public alias. */
export type BrushStrokeData = BrushStroke;

const pointSegDist = (
    px: number,
    py: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
): number => {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 <= 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    return Math.hypot(px - cx, py - cy);
}

/** Evenly subsample a path down to `max` points, always keeping the first and last. */
const subsamplePoints = (points: number[][], max: number): number[][] => {
    if (points.length <= max) return points;
    const out: number[][] = [];
    const stride = (points.length - 1) / (max - 1);
    for (let i = 0; i < max; i++) out.push(points[Math.round(i * stride)]);
    return out;
}

/**
 * Paint one soft-edged freehand censor stroke onto an ImageData in place (#106).
 * Mirrors the Rust `edits.rs::paint_brush` exactly (same feather smoothstep and
 * black/blur blend) so the canvas preview is WYSIWYG with the published master.
 */
export const applyBrushStroke = (img: ImageData, stroke: BrushStrokeData): void => {
    const { width: W, height: H, data: d } = img;
    if (!stroke.points || stroke.points.length === 0) return;
    const radius = Math.max(1, stroke.radius * W);
    const inner = radius * (1 - Math.max(0, Math.min(1, stroke.feather ?? 0)));
    const blur = stroke.kind === `blur`;
    // Bound the path length so the O(points × pixels) blend below can never be
    // driven into a tab-freezing DoS by adversarial edit data (#157). A real
    // freehand stroke is far under the cap, so this is a no-op for genuine strokes;
    // an oversized path is evenly subsampled to keep its overall shape.
    const rawPoints =
        stroke.points.length > MAX_STROKE_POINTS
            ? subsamplePoints(stroke.points, MAX_STROKE_POINTS)
            : stroke.points;
    const pts = rawPoints.map((p) => [p[0] * W, p[1] * H] as [number, number]);

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of pts) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
    }
    const x0 = Math.max(0, Math.floor(minX - radius));
    const y0 = Math.max(0, Math.floor(minY - radius));
    const x1 = Math.min(W, Math.ceil(maxX + radius));
    const y1 = Math.min(H, Math.ceil(maxY + radius));
    if (x1 <= x0 || y1 <= y0) return;

    // For a blur brush, blur the bounding box once on a copy and sample from it.
    let cd: Uint8ClampedArray | null = null;
    if (blur) {
        const clone: PixelBuffer = {
            data: new Uint8ClampedArray(d),
            width: W,
            height: H,
        };
        boxBlurRect(
            clone,
            x0 / W,
            y0 / H,
            (x1 - x0) / W,
            (y1 - y0) / H,
            blurRadiusPx(stroke.blur_strength, W),
        );
        cd = clone.data;
    }

    const distToPath = (px: number, py: number): number => {
        if (pts.length === 1) return Math.hypot(px - pts[0][0], py - pts[0][1]);
        let m = Infinity;
        for (let i = 0; i < pts.length - 1; i++) {
            const dist = pointSegDist(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
            if (dist < m) m = dist;
        }
        return m;
    };

    for (let cy = y0; cy < y1; cy++) {
        for (let cx = x0; cx < x1; cx++) {
            const dist = distToPath(cx + 0.5, cy + 0.5);
            let alpha: number;
            if (dist <= inner) alpha = 1;
            else if (dist >= radius || radius <= inner) alpha = 0;
            else {
                const t = (radius - dist) / (radius - inner);
                alpha = t * t * (3 - 2 * t);
            }
            if (alpha <= 0) continue;
            const i = (cy * W + cx) * 4;
            const tr = cd ? cd[i] : 0;
            const tg = cd ? cd[i + 1] : 0;
            const tb = cd ? cd[i + 2] : 0;
            d[i] = Math.round(d[i] * (1 - alpha) + tr * alpha);
            d[i + 1] = Math.round(d[i + 1] * (1 - alpha) + tg * alpha);
            d[i + 2] = Math.round(d[i + 2] * (1 - alpha) + tb * alpha);
        }
    }
}

/** @deprecated Use {@link HealSpot} from `./types` — kept as a public alias. */
export type HealSpotData = HealSpot;

/** Bilinear sample of an RGBA buffer at fractional PIXEL-INDEX coords (integer =
 *  pixel centre), clamped to the image edge. Returns [r, g, b]. */
const bilinearSampleRgb = (
    d: Uint8ClampedArray,
    W: number,
    H: number,
    fx: number,
    fy: number,
): [number, number, number] => {
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const get = (x: number, y: number, ch: number): number => {
        const cx = x < 0 ? 0 : x >= W ? W - 1 : x;
        const cy = y < 0 ? 0 : y >= H ? H - 1 : y;
        return d[(cy * W + cx) * 4 + ch];
    };
    const out: [number, number, number] = [0, 0, 0];
    for (let ch = 0; ch < 3; ch++) {
        const top = get(x0, y0, ch) * (1 - tx) + get(x0 + 1, y0, ch) * tx;
        const bot = get(x0, y0 + 1, ch) * (1 - tx) + get(x0 + 1, y0 + 1, ch) * tx;
        out[ch] = top * (1 - ty) + bot * ty;
    }
    return out;
}

/**
 * Apply one spot-removal / heal patch onto an ImageData in place (#157).
 * Mirrors the Rust `edits.rs::apply_heal_spot` exactly: the target disc is filled
 * from the offset SOURCE patch; in `heal` mode a mean-seeded SOR Poisson solve adds
 * a correction so the patch keeps the source texture but adopts the destination's
 * surrounding colour (seamless). The result is feathered into the original, so the
 * canvas preview is WYSIWYG with the published master.
 */
export const applyHealSpot = (img: ImageData, spot: HealSpotData): void => {
    const { width: W, height: H, data: d } = img;
    if (W === 0 || H === 0) return;
    const radius = Math.max(1, spot.radius * W);
    const inner = radius * (1 - Math.max(0, Math.min(1, spot.feather ?? 0)));
    const tcx = spot.target[0] * W;
    const tcy = spot.target[1] * H;
    const ox = spot.source[0] * W - tcx;
    const oy = spot.source[1] * H - tcy;

    const rCeil = Math.ceil(radius) + 1;
    const tcxi = Math.floor(tcx);
    const tcyi = Math.floor(tcy);
    const x0 = Math.max(0, tcxi - rCeil);
    const y0 = Math.max(0, tcyi - rCeil);
    const x1 = Math.min(W, tcxi + rCeil + 1);
    const y1 = Math.min(H, tcyi + rCeil + 1);
    if (x1 <= x0 || y1 <= y0) return;
    const bw = x1 - x0;
    const bh = y1 - y0;
    const idx = (c: number, r: number) => r * bw + c;

    // Snapshot the source pixels BEFORE we mutate, so overlapping spots stay stable.
    const srcCopy = new Uint8ClampedArray(d);

    const srcArr = new Float64Array(bw * bh * 3);
    const dstArr = new Float64Array(bw * bh * 3);
    const dist = new Float64Array(bw * bh);
    const mask = new Uint8Array(bw * bh);
    for (let r = 0; r < bh; r++) {
        for (let c = 0; c < bw; c++) {
            const gx = x0 + c;
            const gy = y0 + r;
            const dx = gx + 0.5 - tcx;
            const dy = gy + 0.5 - tcy;
            const dd = Math.hypot(dx, dy);
            const i = idx(c, r);
            dist[i] = dd;
            mask[i] = dd < radius ? 1 : 0;
            const s = bilinearSampleRgb(srcCopy, W, H, gx + ox, gy + oy);
            const di = (gy * W + gx) * 4;
            for (let ch = 0; ch < 3; ch++) {
                srcArr[i * 3 + ch] = s[ch];
                dstArr[i * 3 + ch] = srcCopy[di + ch];
            }
        }
    }

    const heal = spot.kind !== `clone`;
    const corr = new Float64Array(bw * bh * 3);
    if (heal) {
        for (let i = 0; i < bw * bh; i++) {
            if (!mask[i]) {
                for (let ch = 0; ch < 3; ch++) corr[i * 3 + ch] = dstArr[i * 3 + ch] - srcArr[i * 3 + ch];
            }
        }
        // Seed the disc interior with the mean boundary offset (fixes the constant
        // component instantly so small spots converge), then SOR-relax the rest.
        const sum = [0, 0, 0];
        let cnt = 0;
        for (let r = 1; r < bh - 1; r++) {
            for (let c = 1; c < bw - 1; c++) {
                const i = idx(c, r);
                if (mask[i]) continue;
                if (mask[idx(c - 1, r)] || mask[idx(c + 1, r)] || mask[idx(c, r - 1)] || mask[idx(c, r + 1)]) {
                    for (let ch = 0; ch < 3; ch++) sum[ch] += corr[i * 3 + ch];
                    cnt++;
                }
            }
        }
        const mean = cnt > 0 ? [sum[0] / cnt, sum[1] / cnt, sum[2] / cnt] : [0, 0, 0];
        for (let i = 0; i < bw * bh; i++) {
            if (mask[i]) for (let ch = 0; ch < 3; ch++) corr[i * 3 + ch] = mean[ch];
        }
        const iters = Math.min(600, Math.max(48, Math.round(Math.max(bw, bh) * 2)));
        const omega = 1.8;
        for (let it = 0; it < iters; it++) {
            for (let r = 1; r < bh - 1; r++) {
                for (let c = 1; c < bw - 1; c++) {
                    const i = idx(c, r);
                    if (!mask[i]) continue;
                    for (let ch = 0; ch < 3; ch++) {
                        const avg =
                            0.25 *
                            (corr[idx(c - 1, r) * 3 + ch] +
                                corr[idx(c + 1, r) * 3 + ch] +
                                corr[idx(c, r - 1) * 3 + ch] +
                                corr[idx(c, r + 1) * 3 + ch]);
                        corr[i * 3 + ch] += omega * (avg - corr[i * 3 + ch]);
                    }
                }
            }
        }
    }

    for (let r = 0; r < bh; r++) {
        for (let c = 0; c < bw; c++) {
            const i = idx(c, r);
            if (!mask[i]) continue;
            const dd = dist[i];
            let alpha: number;
            if (dd <= inner) alpha = 1;
            else if (dd >= radius || radius <= inner) alpha = 0;
            else {
                const t = (radius - dd) / (radius - inner);
                alpha = t * t * (3 - 2 * t);
            }
            if (alpha <= 0) continue;
            const gx = x0 + c;
            const gy = y0 + r;
            const di = (gy * W + gx) * 4;
            for (let ch = 0; ch < 3; ch++) {
                const healed = srcArr[i * 3 + ch] + corr[i * 3 + ch];
                d[di + ch] = Math.round(dstArr[i * 3 + ch] * (1 - alpha) + healed * alpha);
            }
        }
    }
}

/** Separable box blur over a single Float32 plane (clamped edges). */
const blurPlane = (src: Float32Array, w: number, h: number, r: number): Float32Array => {
    const n = w * h;
    const tmp = new Float32Array(n);
    const out = new Float32Array(n);
    const win = 2 * r + 1;
    const cx = (x: number) => (x < 0 ? 0 : x >= w ? w - 1 : x);
    const cy = (y: number) => (y < 0 ? 0 : y >= h ? h - 1 : y);
    for (let y = 0; y < h; y++) {
        const row = y * w;
        let acc = 0;
        for (let x = -r; x <= r; x++) acc += src[row + cx(x)]!;
        for (let x = 0; x < w; x++) {
            tmp[row + x] = acc / win;
            acc += src[row + cx(x + r + 1)]! - src[row + cx(x - r)]!;
        }
    }
    for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let y = -r; y <= r; y++) acc += tmp[cy(y) * w + x]!;
        for (let y = 0; y < h; y++) {
            out[y * w + x] = acc / win;
            acc += tmp[cy(y + r + 1) * w + x]! - tmp[cy(y - r) * w + x]!;
        }
    }
    return out;
};

/**
 * VIEW-ONLY "Visualize spots" overlay (#157) — Lightroom's look: a BLACK-AND-WHITE EDGE view
 * where a dust spot appears as a bright OUTLINE (ring), interior dark, on a black field. Never
 * baked into the master; mutates `img` in place. `sensitivity` ∈ [0,1] is the slider (right =
 * more sensitive = more/fainter spots, like Lightroom's threshold).
 *
 * Method (from a methods survey — Lightroom's is an edge/"Find Edges" view, not a filled blob):
 * (1) blur the luma a touch to the dust-EDGE scale so the soft edge is captured and pixel noise
 * dies; (2) take the GRADIENT MAGNITUDE — this fires on the transition (the spot's rim) and stays
 * dark in the flat interior and flat sky, so spots read as bright rings; (3) normalise by the
 * SMOOTH-AREA gradient noise so a faint dust edge on a clean sky reads as several σ; (4) SMOOTHSTEP
 * the σ value so the background stays pure black and edges saturate to white. One box blur + one
 * gradient pass on a single luma channel — cheap per frame.
 */
export const revealSpotsHighPass = (img: ImageData, sensitivity = 0.5): void => {
    const { width: W, height: H, data: d } = img;
    if (W === 0 || H === 0) return;
    const n = W * H;
    const luma = new Float32Array(n);
    for (let i = 0; i < n; i++) luma[i] = (0.299 * d[i * 4]! + 0.587 * d[i * 4 + 1]! + 0.114 * d[i * 4 + 2]!) / 255;

    // Blur to the dust-EDGE scale (captures the soft rim, suppresses pixel noise), then take the
    // gradient magnitude. Radii are relative to the image so the look is stable at any resolution.
    const blurR = Math.max(2, Math.round(0.0013 * W));
    const step = Math.max(1, Math.round(0.0008 * W));
    const lb = blurPlane(luma, W, H, blurR);
    const cX = (x: number) => (x < 0 ? 0 : x >= W ? W - 1 : x);
    const cY = (y: number) => (y < 0 ? 0 : y >= H ? H - 1 : y);
    const grad = new Float32Array(n);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const gx = lb[y * W + cX(x + step)]! - lb[y * W + cX(x - step)]!;
            const gy = lb[cY(y + step) * W + x]! - lb[cY(y - step) * W + x]!;
            grad[y * W + x] = Math.sqrt(gx * gx + gy * gy);
        }
    }

    // Smooth-area gradient noise σ = a LOW percentile of the gradient (the median is inflated by
    // textured water/foliage, which would drown out the faint sky-dust rings). Sparse grid = cheap.
    const samples: number[] = [];
    for (let i = 0; i < n; i += 311) samples.push(grad[i]!);
    samples.sort((a, b) => a - b);
    const sigma = Math.max(1e-4, 1.253 * (samples[Math.floor(0.15 * samples.length)] ?? 1e-4));

    // Slider maps to the noise-floor threshold in σ units: right = lower floor = more spots
    // (like Lightroom — far right shows "spots everywhere"). A NARROW window (steep transition)
    // makes spots pop to white instead of grey, and the wide t0 span gives the slider real reach.
    const t0 = 6 - sensitivity * 4.5; // 6σ (only the clearest spots) … 1.5σ (all faint + noise)
    const t1 = t0 + 3;
    const inv = 1 / (t1 - t0);
    for (let i = 0; i < n; i++) {
        const z = grad[i]! / sigma; // edge strength in σ units
        let s = (z - t0) * inv;
        s = s < 0 ? 0 : s > 1 ? 1 : s;
        s = s * s * (3 - 2 * s); // smoothstep: black field, saturated white edges
        const v = Math.pow(s, 0.8) * 255; // mild gamma lift so faint edges read
        d[i * 4] = v;
        d[i * 4 + 1] = v;
        d[i * 4 + 2] = v; // greyscale; alpha untouched
    }
};

const boxBlurH = (buf: Uint8ClampedArray, w: number, h: number, r: number): void => {
    for (let row = 0; row < h; row++) {
        let sr = 0, sg = 0, sb = 0;
        // Seed with the window CENTERED ONE STEP BEFORE col 0 — cols [0, r), NOT [0, r].
        // The slide loop below applies its first add at col 0 (adding inCol = r), so
        // seeding with [0, r] would count buf[r] twice and shift a uniform field by
        // (r+2)/(r+1) at the low edge (the 🔭-1 box-blur bug). Mirrors Rust blur_region.
        const first = row * w * 4;
        for (let i = 0; i < r; i++) {
            const col = Math.min(i, w - 1);
            sr += buf[first + col * 4];
            sg += buf[first + col * 4 + 1];
            sb += buf[first + col * 4 + 2];
        }
        for (let col = 0; col < w; col++) {
            const outCol = col - r - 1;
            const inCol = col + r;
            if (outCol >= 0) {
                const oi = (row * w + outCol) * 4;
                sr -= buf[oi];
                sg -= buf[oi + 1];
                sb -= buf[oi + 2];
            }
            if (inCol < w) {
                const ii = (row * w + inCol) * 4;
                sr += buf[ii];
                sg += buf[ii + 1];
                sb += buf[ii + 2];
            }
            const count = Math.min(col + r, w - 1) - Math.max(col - r, 0) + 1;
            const ci = (row * w + col) * 4;
            buf[ci] = Math.round(sr / count);
            buf[ci + 1] = Math.round(sg / count);
            buf[ci + 2] = Math.round(sb / count);
        }
    }
}

const boxBlurV = (buf: Uint8ClampedArray, w: number, h: number, r: number): void => {
    for (let col = 0; col < w; col++) {
        let sr = 0, sg = 0, sb = 0;
        const firstIdx = col * 4;
        // Same 🔭-1 fix as boxBlurH: seed with rows [0, r) so the slide loop's first
        // add at row 0 lands the window correctly.
        for (let i = 0; i < r; i++) {
            const row = Math.min(i, h - 1);
            sr += buf[row * w * 4 + firstIdx];
            sg += buf[row * w * 4 + firstIdx + 1];
            sb += buf[row * w * 4 + firstIdx + 2];
        }
        for (let row = 0; row < h; row++) {
            const outRow = row - r - 1;
            const inRow = row + r;
            if (outRow >= 0) {
                const oi = outRow * w * 4 + col * 4;
                sr -= buf[oi];
                sg -= buf[oi + 1];
                sb -= buf[oi + 2];
            }
            if (inRow < h) {
                const ii = inRow * w * 4 + col * 4;
                sr += buf[ii];
                sg += buf[ii + 1];
                sb += buf[ii + 2];
            }
            const count = Math.min(row + r, h - 1) - Math.max(row - r, 0) + 1;
            const ci = row * w * 4 + col * 4;
            buf[ci] = Math.round(sr / count);
            buf[ci + 1] = Math.round(sg / count);
            buf[ci + 2] = Math.round(sb / count);
        }
    }
}
