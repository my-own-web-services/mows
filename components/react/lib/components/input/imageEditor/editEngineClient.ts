/**
 * Main-thread client for the off-thread `edit-engine` wasm (ARCHITECTURE.md Phase 3).
 *
 * It owns a single {@link Worker} that runs the wasm engine AND holds the image pixels.
 * The main thread never decodes or scans the 42 MP source: it hands it over once as an
 * {@link ImageBitmap} ({@link setSourceFromElement}, decoded off-thread by
 * `createImageBitmap`) and the worker reads the bytes, computes the histogram, downscales
 * to the display resolution and renders — so opening, zooming and editing never block the
 * cursor. Per-frame the main thread only posts the tiny edits + draws the finished frame;
 * renders are COALESCED so a fast drag never queues up work (the on-screen result simply
 * lags slightly, which is the intended trade).
 *
 * The wasm runs the SAME Rust `apply_edits` as the server publish bake (verified
 * pixel-identical by the parity gate), so the accelerated render is the canonical one.
 */
import wasmUrl from "./wasm/edit_engine_bg.wasm?url";
import EditEngineWorker from "./editEngine.worker?worker";
import type { ImageEdits } from "./types";
import type { ColorCurvesHistogram } from "../colorCurves/applyCurves";
import type { DustSpot } from "./dustDetect";

interface RenderedResult {
    width: number;
    height: number;
    data: ArrayBuffer;
}

/** Reply to {@link setSourceFromElement}: the source dimensions + its histogram, both
 *  computed in the worker, plus a `token` identifying THIS upload. */
export interface EditEngineSourceInfo {
    width: number;
    height: number;
    histogram: ColorCurvesHistogram;
    /** Identifies the source the worker currently holds. A caller must pass this to
     *  {@link isEditEngineSourceCurrent} before trusting a preview/export against its
     *  own upload — a second editor instance overwrites the shared worker's pixels. */
    token: number;
}

interface WorkerMessage {
    type: `ready` | `rendered` | `error` | `sourceInfo` | `spots`;
    id: number;
    width?: number;
    height?: number;
    data?: ArrayBuffer;
    histogram?: ColorCurvesHistogram;
    spots?: DustSpot[];
    error?: string;
}

let worker: Worker | null = null;
let initPromise: Promise<void> | null = null;
let ready = false;
let nextId = 1;
// The module-global worker holds exactly ONE image. When a second ImageEditor uploads,
// the worker's pixels are replaced — so every upload gets a monotonic token and the token
// the worker currently holds is tracked here. A render/export is only trustworthy while the
// caller's token is still the current one; otherwise the caller must use its JS fallback (a
// stale gate would render/EXPORT one editor's edits over another's pixels — a privacy risk
// for censor/heal). See {@link isEditEngineSourceCurrent}.
let sourceTokenCounter = 0;
let currentSourceToken = 0;
// Refcount of live ImageEditor instances sharing the worker, so the worker (and its full-res
// ~170 MB pixel cache) is torn down when the LAST editor unmounts — not leaked for the rest of
// the page's lifetime (#244).
let refCount = 0;
const pending = new Map<number, { resolve: (result: RenderedResult) => void; reject: (error: Error) => void }>();
const sourceInfoPending = new Map<
    number,
    { resolve: (info: Omit<EditEngineSourceInfo, `token`>) => void; reject: (error: Error) => void }
>();
const spotsPending = new Map<number, { resolve: (spots: DustSpot[]) => void; reject: (error: Error) => void }>();

/** Whether the accelerated engine can run here (Worker + a DOM to read canvases).
 *  When false, callers keep the JS renderer. */
export const isEditEngineSupported = (): boolean =>
    typeof Worker !== `undefined` && typeof document !== `undefined`;

/** True while `token` (from {@link setSourceFromElement}) is still the source the worker
 *  holds. A stale token means another editor overwrote the pixels — the caller must fall
 *  back to its JS path rather than render/export foreign pixels (#237). */
export const isEditEngineSourceCurrent = (token: number | null | undefined): boolean =>
    token != null && token !== 0 && token === currentSourceToken;

/** Register a live editor instance sharing the worker. Pair with {@link releaseEditEngine}
 *  on unmount so the worker is disposed when the last instance goes away (#244). */
export const acquireEditEngine = (): void => {
    refCount += 1;
};

/** Deregister a live editor instance; disposes the worker (freeing the full-res pixel cache)
 *  once the last instance has released (#244). */
export const releaseEditEngine = (): void => {
    refCount = Math.max(0, refCount - 1);
    if (refCount === 0) disposeEditEngine();
};

/** Live editor instance count (test hook). */
export const getEditEngineRefCount = (): number => refCount;

/** Whether the worker is started AND the wasm has finished loading. */
export const isEditEngineWorkerReady = (): boolean => ready;

/** Start the worker and load the wasm (idempotent). Resolves when ready. */
export const initEditEngineWorker = (): Promise<void> => {
    if (initPromise) return initPromise;
    if (!isEditEngineSupported()) {
        initPromise = Promise.reject(new Error(`accelerated engine not supported here`));
        return initPromise;
    }

    const instance = new EditEngineWorker();
    worker = instance;

    initPromise = new Promise<void>((resolveInit, rejectInit) => {
        instance.onmessage = (event: MessageEvent<WorkerMessage>) => {
            const message = event.data;
            if (message.type === `ready`) {
                ready = true;
                resolveInit();
                return;
            }
            if (message.type === `sourceInfo`) {
                const entry = sourceInfoPending.get(message.id);
                if (!entry) return;
                sourceInfoPending.delete(message.id);
                entry.resolve({
                    width: message.width ?? 0,
                    height: message.height ?? 0,
                    histogram: message.histogram ?? { rgb: [], r: [], g: [], b: [] },
                });
                return;
            }
            if (message.type === `spots`) {
                const entry = spotsPending.get(message.id);
                if (!entry) return;
                spotsPending.delete(message.id);
                entry.resolve(message.spots ?? []);
                return;
            }
            const entry = pending.get(message.id);
            if (message.type === `rendered`) {
                if (!entry) return;
                pending.delete(message.id);
                entry.resolve({
                    width: message.width ?? 0,
                    height: message.height ?? 0,
                    data: message.data ?? new ArrayBuffer(0),
                });
                return;
            }
            // type === "error": rejects its caller; an error with no matching pending
            // entry is an init failure.
            const error = new Error(message.error ?? `edit-engine worker error`);
            const sourceEntry = sourceInfoPending.get(message.id);
            const spotsEntry = spotsPending.get(message.id);
            if (entry) {
                pending.delete(message.id);
                entry.reject(error);
            } else if (sourceEntry) {
                sourceInfoPending.delete(message.id);
                sourceEntry.reject(error);
            } else if (spotsEntry) {
                spotsPending.delete(message.id);
                spotsEntry.reject(error);
            } else {
                rejectInit(error);
            }
        };

        instance.onerror = (event: ErrorEvent) => {
            const error = new Error(`edit-engine worker crashed: ${event.message}`);
            rejectInit(error);
            for (const entry of pending.values()) entry.reject(error);
            for (const entry of sourceInfoPending.values()) entry.reject(error);
            for (const entry of spotsPending.values()) entry.reject(error);
            pending.clear();
            sourceInfoPending.clear();
            spotsPending.clear();
        };

        instance.postMessage({ type: `init`, id: nextId++, wasmUrl });
    });

    return initPromise;
};

/** Serialise edits to the engine JSON. The three list fields are coerced to `[]` when
 *  null/undefined — serde's `default` applies only to ABSENT keys, never explicit null. */
const toEngineEditsJson = (edits: ImageEdits): string =>
    JSON.stringify({
        ...edits,
        censor_regions: edits.censor_regions ?? [],
        brush_strokes: edits.brush_strokes ?? [],
        heal_spots: edits.heal_spots ?? [],
    });

const toImageData = (result: RenderedResult): ImageData =>
    new ImageData(new Uint8ClampedArray(result.data), result.width, result.height);

/** Decode the source to RGBA on the main thread WITHOUT freezing it: draw + read it in
 *  horizontal strips, yielding between strips so no single task exceeds a frame (reading a
 *  42 MP image in one `getImageData`/`createImageBitmap` blocks the cursor ~300 ms). */
const decodeSourceChunked = async (
    source: HTMLImageElement | HTMLCanvasElement | ImageData,
): Promise<{ rgba: ArrayBuffer; width: number; height: number }> => {
    if (typeof ImageData !== `undefined` && source instanceof ImageData) {
        return { rgba: source.data.slice().buffer, width: source.width, height: source.height };
    }
    let width: number;
    let height: number;
    if (typeof HTMLCanvasElement !== `undefined` && source instanceof HTMLCanvasElement) {
        width = source.width;
        height = source.height;
    } else {
        const image = source as HTMLImageElement;
        width = image.naturalWidth || image.width;
        height = image.naturalHeight || image.height;
    }
    const canvas = document.createElement(`canvas`);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext(`2d`, { willReadFrequently: true });
    if (!context) throw new Error(`2d context unavailable`);
    const full = new Uint8ClampedArray(width * height * 4);
    const stripHeight = Math.max(1, Math.ceil(height / 16));
    for (let y = 0; y < height; y += stripHeight) {
        const sh = Math.min(stripHeight, height - y);
        context.drawImage(source as CanvasImageSource, 0, y, width, sh, 0, y, width, sh);
        full.set(context.getImageData(0, y, width, sh).data, y * width * 4);
        // Yield so pointer/scroll handlers run between strips — the open never freezes.
        await new Promise((resolve) => setTimeout(resolve));
    }
    return { rgba: full.buffer, width, height };
};

/** Hand the source to the worker, decoded in non-blocking chunks on the main thread; the
 *  worker caches the full-resolution bytes and computes the histogram off-thread. Resolves
 *  with the dimensions + histogram. */
export const setSourceFromElement = async (
    source: HTMLImageElement | HTMLCanvasElement | ImageData,
): Promise<EditEngineSourceInfo> => {
    await initEditEngineWorker();
    const instance = worker;
    if (!instance) throw new Error(`edit-engine worker not available`);
    const { rgba, width, height } = await decodeSourceChunked(source);
    // Claim the worker's single source slot for this upload. Assigned synchronously with
    // the post so two instances uploading concurrently can't disagree about who won.
    const token = ++sourceTokenCounter;
    currentSourceToken = token;
    return new Promise<EditEngineSourceInfo>((resolve, reject) => {
        const id = nextId++;
        sourceInfoPending.set(id, { resolve: (info) => resolve({ ...info, token }), reject });
        instance.postMessage({ type: `setSource`, id, rgba, width, height }, [rgba]);
    });
};

/** Detect dust / lens spots in the cached source, OFF the main thread. Returns normalised
 *  spots (x/y in [0,1], radius as a fraction of width). Requires {@link setSourceFromElement}. */
export const detectSpots = async (): Promise<DustSpot[]> => {
    await initEditEngineWorker();
    const instance = worker;
    if (!instance) throw new Error(`edit-engine worker not available`);
    return new Promise<DustSpot[]>((resolve, reject) => {
        const id = nextId++;
        spotsPending.set(id, { resolve, reject });
        instance.postMessage({ type: `detectSpots`, id });
    });
};

// ── Live preview: coalesced single-in-flight rendering of the cached source ──────

let previewInFlight = false;
let previewPending: {
    editsJson: string;
    edge: number;
    reveal: number | null;
    onResult: (image: ImageData) => void;
} | null = null;

const pumpPreview = (): void => {
    if (previewInFlight || !previewPending || !worker || !ready) return;
    const job = previewPending;
    previewPending = null;
    previewInFlight = true;
    const id = nextId++;
    pending.set(id, {
        resolve: (result) => {
            previewInFlight = false;
            job.onResult(toImageData(result));
            pumpPreview();
        },
        reject: (error) => {
            previewInFlight = false;
            console.error(`edit-engine preview render failed`, error);
            pumpPreview();
        },
    });
    worker.postMessage({ type: `render`, id, editsJson: job.editsJson, edge: job.edge, reveal: job.reveal });
};

/** Request a preview render of the cached source with `edits`, downscaled to display
 *  long-edge `edge` — all off the main thread. Coalesced: only the latest request is
 *  kept, so rapid edits/zoom never pile up. When `reveal` is a number, the worker also
 *  applies the view-only "visualize spots" high-pass at that sensitivity OFF the main
 *  thread (#239) — the multi-pass filter never runs on the main thread per frame.
 *  Requires {@link setSourceFromElement} first. */
export const renderPreview = (
    edits: ImageEdits,
    edge: number,
    onResult: (image: ImageData) => void,
    reveal: number | null = null,
): void => {
    previewPending = { editsJson: toEngineEditsJson(edits), edge, reveal, onResult };
    pumpPreview();
};

// ── One-shot full-resolution export from the worker's cached source ──────────────

/** Render the FULL-resolution cached source through `edits` and return a Blob — off the
 *  main thread (no 42 MP work here). Requires {@link setSourceFromElement} first. */
export const renderEditedBlobFromWorkerSource = async (
    edits: ImageEdits,
    type = `image/png`,
    quality?: number,
): Promise<Blob> => {
    await initEditEngineWorker();
    const instance = worker;
    if (!instance) throw new Error(`edit-engine worker not available`);
    const result = await new Promise<RenderedResult>((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        instance.postMessage({ type: `renderFull`, id, editsJson: toEngineEditsJson(edits) });
    });
    const imageData = toImageData(result);
    const canvas = document.createElement(`canvas`);
    canvas.width = imageData.width;
    canvas.height = imageData.height;
    canvas.getContext(`2d`)!.putImageData(imageData, 0, 0);
    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error(`canvas.toBlob returned null`))),
            type,
            quality,
        );
    });
};

/** Tear down the worker (e.g. on unmount). Safe to call when none exists. */
export const disposeEditEngine = (): void => {
    if (worker) {
        worker.terminate();
        worker = null;
    }
    initPromise = null;
    ready = false;
    currentSourceToken = 0;
    previewInFlight = false;
    previewPending = null;
    pending.clear();
    sourceInfoPending.clear();
    spotsPending.clear();
};
