/// <reference lib="webworker" />
/**
 * Dedicated worker that runs the `edit-engine` wasm AND owns the image pixels, OFF the
 * main thread (ARCHITECTURE.md Phase 3). It renders through the SAME Rust `apply_edits`
 * the server publish bake uses, so the in-browser result and the published master agree
 * by construction (proven by the cross-engine ±1-LSB parity gate).
 *
 * The main thread NEVER touches the 42 MP pixels: it hands the source over once as an
 * `ImageBitmap` (`setSourceBitmap`, decoded off-thread by `createImageBitmap`); the worker
 * reads it into an `OffscreenCanvas`, computes the histogram, downscales to the requested
 * display `edge` (cached), and renders — all here. So opening the editor, zooming, and
 * editing never block the cursor.
 *
 * Protocol (main → worker):
 *   { type: "init",           id, wasmUrl }                       → { type: "ready", id }
 *   { type: "setSourceBitmap",id, bitmap }                        → { type: "sourceInfo", id, width, height, histogram }
 *   { type: "render",         id, editsJson, edge }               → { type: "rendered", id, … }
 *   { type: "renderFull",     id, editsJson }                     → { type: "rendered", id, … }   (full-res export)
 *   { type: "renderOnce",     id, rgba, width, height, editsJson }→ { type: "rendered", id, … }   (self-contained)
 * Replies transfer the result ArrayBuffer. Failures → { type: "error", id, error }.
 * `onmessage` is registered synchronously and the wasm `init` is awaited inside it.
 */
import init, { render_rgba } from "./wasm/edit_engine.js";
import { detectDustSpots } from "./dustDetect";
import { revealSpotsHighPass } from "./imageEditHelpers";

interface InitMessage {
    type: `init`;
    id: number;
    wasmUrl: string;
}
interface SetSourceMessage {
    type: `setSource`;
    id: number;
    rgba: ArrayBuffer;
    width: number;
    height: number;
}
interface RenderMessage {
    type: `render`;
    id: number;
    editsJson: string;
    edge: number;
    /** When a number, the worker applies the view-only "visualize spots" high-pass at this
     *  sensitivity to the rendered frame — OFF the main thread (#239). `null`/absent = no reveal. */
    reveal?: number | null;
}
interface RenderFullMessage {
    type: `renderFull`;
    id: number;
    editsJson: string;
}
interface RenderOnceMessage {
    type: `renderOnce`;
    id: number;
    rgba: ArrayBuffer;
    width: number;
    height: number;
    editsJson: string;
}
interface DetectSpotsMessage {
    type: `detectSpots`;
    id: number;
}
type InboundMessage =
    | InitMessage
    | SetSourceMessage
    | RenderMessage
    | RenderFullMessage
    | RenderOnceMessage
    | DetectSpotsMessage;

/** Resolution the dust detector runs at (off-thread). The detector is resolution-relative;
 *  ~2.5 K is enough to find real dust without the noise of the full 42 MP. */
const DETECT_EDGE = 2560;

const ctx = self as unknown as DedicatedWorkerGlobalScope;

let ready: Promise<unknown> | null = null;

// Full-resolution source + a cached downscale at the last requested display edge.
let sourceBytes: Uint8Array | null = null;
let sourceWidth = 0;
let sourceHeight = 0;
let scaledBytes: Uint8Array | null = null;
let scaledWidth = 0;
let scaledHeight = 0;
let scaledEdge = -1;

// Cache of the last CLEAN preview render (before the view-only dust-reveal overlay). The
// "visualize spots" sensitivity slider does not change the engine output, so dragging it
// re-applies only the cheap reveal pass to this cache instead of re-running the wasm (#239).
let previewCacheJson: string | null = null;
let previewCacheEdge = -1;
let previewCacheBytes: Uint8Array | null = null;
let previewCacheWidth = 0;
let previewCacheHeight = 0;

/** Per-channel histogram over the full source (matches `computeColorCurvesHistogram`). */
const computeHistogram = (bytes: Uint8Array) => {
    const rgb = new Array<number>(256).fill(0);
    const r = new Array<number>(256).fill(0);
    const g = new Array<number>(256).fill(0);
    const b = new Array<number>(256).fill(0);
    for (let i = 0; i < bytes.length; i += 4) {
        const ri = bytes[i]!;
        const gi = bytes[i + 1]!;
        const bi = bytes[i + 2]!;
        r[ri]!++;
        g[gi]!++;
        b[bi]!++;
        const lum = Math.min(255, Math.round(0.2126 * ri + 0.7152 * gi + 0.0722 * bi));
        rgb[lum]!++;
    }
    return { rgb, r, g, b };
};

/** Downscale the full source to a longest edge of `edge` (off the main thread), caching
 *  the result so a stable zoom level reuses it. `edge >= source` returns the source. */
const ensureScaled = (edge: number) => {
    if (scaledBytes && scaledEdge === edge) return;
    if (!sourceBytes) throw new Error(`render before setSourceBitmap`);
    const longEdge = Math.max(sourceWidth, sourceHeight);
    if (longEdge <= edge) {
        scaledBytes = sourceBytes;
        scaledWidth = sourceWidth;
        scaledHeight = sourceHeight;
        scaledEdge = edge;
        return;
    }
    const scale = edge / longEdge;
    const w = Math.max(1, Math.round(sourceWidth * scale));
    const h = Math.max(1, Math.round(sourceHeight * scale));
    const srcCanvas = new OffscreenCanvas(sourceWidth, sourceHeight);
    const sctx = srcCanvas.getContext(`2d`)!;
    sctx.putImageData(new ImageData(new Uint8ClampedArray(sourceBytes), sourceWidth, sourceHeight), 0, 0);
    const dstCanvas = new OffscreenCanvas(w, h);
    const dctx = dstCanvas.getContext(`2d`)!;
    dctx.imageSmoothingEnabled = true;
    dctx.imageSmoothingQuality = `high`;
    dctx.drawImage(srcCanvas, 0, 0, w, h);
    const image = dctx.getImageData(0, 0, w, h);
    scaledBytes = new Uint8Array(image.data.buffer);
    scaledWidth = w;
    scaledHeight = h;
    scaledEdge = edge;
};

const renderAndPost = (id: number, rgba: Uint8Array, width: number, height: number, editsJson: string) => {
    const result = render_rgba(rgba, width, height, editsJson);
    const outWidth = result.width;
    const outHeight = result.height;
    const data = result.into_data();
    ctx.postMessage({ type: `rendered`, id, width: outWidth, height: outHeight, data: data.buffer }, [
        data.buffer,
    ]);
};

/** Render (or reuse the cached) clean preview at `edge`, then apply the view-only dust-reveal
 *  high-pass HERE (off the main thread) when `reveal` is set, and post the frame (#239). */
const renderPreviewAndPost = (id: number, editsJson: string, edge: number, reveal: number | null) => {
    let bytes: Uint8Array;
    let width: number;
    let height: number;
    if (previewCacheBytes && previewCacheJson === editsJson && previewCacheEdge === edge) {
        bytes = previewCacheBytes;
        width = previewCacheWidth;
        height = previewCacheHeight;
    } else {
        ensureScaled(edge);
        const result = render_rgba(scaledBytes!, scaledWidth, scaledHeight, editsJson);
        width = result.width;
        height = result.height;
        bytes = new Uint8Array(result.into_data());
        previewCacheBytes = bytes;
        previewCacheJson = editsJson;
        previewCacheEdge = edge;
        previewCacheWidth = width;
        previewCacheHeight = height;
    }
    // Copy out of the cache so the transfer (and the in-place reveal) never mutate it.
    const out = new Uint8ClampedArray(bytes);
    if (reveal != null) {
        revealSpotsHighPass(new ImageData(out, width, height), reveal);
    }
    ctx.postMessage({ type: `rendered`, id, width, height, data: out.buffer }, [out.buffer]);
};

ctx.onmessage = (event: MessageEvent<InboundMessage>) => {
    const message = event.data;

    if (message.type === `init`) {
        ready = init({ module_or_path: message.wasmUrl });
        ready
            .then(() => ctx.postMessage({ type: `ready`, id: message.id }))
            .catch((error: unknown) =>
                ctx.postMessage({ type: `error`, id: message.id, error: String(error) }),
            );
        return;
    }

    if (message.type === `setSource`) {
        // The main thread transferred the (chunk-decoded) full-resolution RGBA bytes; we
        // cache them and compute the histogram HERE so the main thread never scans the
        // 42 MP buffer for it.
        sourceBytes = new Uint8Array(message.rgba);
        sourceWidth = message.width;
        sourceHeight = message.height;
        scaledBytes = null;
        scaledEdge = -1;
        // New pixels invalidate the preview cache.
        previewCacheBytes = null;
        previewCacheJson = null;
        previewCacheEdge = -1;
        ctx.postMessage({
            type: `sourceInfo`,
            id: message.id,
            width: message.width,
            height: message.height,
            histogram: computeHistogram(sourceBytes),
        });
        return;
    }

    if (message.type === `detectSpots`) {
        // Dust detection needs only the cached pixels (no wasm). Run it off-thread on a
        // downscaled copy and return the normalised spots.
        try {
            ensureScaled(DETECT_EDGE);
            const spots = detectDustSpots(scaledBytes!, scaledWidth, scaledHeight);
            ctx.postMessage({ type: `spots`, id: message.id, spots });
        } catch (error) {
            ctx.postMessage({ type: `error`, id: message.id, error: String(error) });
        }
        return;
    }

    const pending = ready ?? Promise.reject(new Error(`edit-engine worker not initialised`));
    pending
        .then(() => {
            if (message.type === `render`) {
                renderPreviewAndPost(message.id, message.editsJson, message.edge, message.reveal ?? null);
            } else if (message.type === `renderFull`) {
                if (!sourceBytes) throw new Error(`renderFull before setSourceBitmap`);
                renderAndPost(message.id, sourceBytes, sourceWidth, sourceHeight, message.editsJson);
            } else {
                renderAndPost(
                    message.id,
                    new Uint8Array(message.rgba),
                    message.width,
                    message.height,
                    message.editsJson,
                );
            }
        })
        .catch((error: unknown) =>
            ctx.postMessage({ type: `error`, id: message.id, error: String(error) }),
        );
};
