/* tslint:disable */
/* eslint-disable */

/**
 * The rendered output of [`render_rgba`]: the RGBA8 pixels plus their dimensions.
 *
 * Dimensions are returned alongside the bytes because edits can change them — a
 * `crop` (or oriented crop) shrinks the image — and the browser worker needs the
 * exact output width/height to build the resulting `ImageData`. Read `width`/
 * `height` first, then consume the object with [`RenderResult::into_data`].
 */
export class RenderResult {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Consume the result and hand the RGBA8 bytes to JS as a `Uint8Array`.
     */
    into_data(): Uint8Array;
    readonly height: number;
    readonly width: number;
}

/**
 * wasm32-only RGBA round-trip entry point for the in-browser editor (Phase 3).
 *
 * The browser worker passes the preview/export source as a tightly-packed,
 * row-major RGBA8 buffer (exactly an `ImageData.data` array) plus the
 * JSON-encoded [`ImageEdits`]; we run the SAME [`apply_edits`] the server uses
 * and return the rendered RGBA8 buffer with its (possibly cropped) dimensions.
 * Running one engine on both sides is what makes the on-screen preview and the
 * published master agree by construction.
 *
 * Alpha is dropped during editing (the engine works in RGB, as on the server) and
 * re-added opaque on output — correct for the opaque photos this editor handles;
 * freshly-exposed rotation corners come out opaque black, matching the JPEG master.
 */
export function render_rgba(rgba: Uint8Array, width: number, height: number, edits_json: string): RenderResult;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_renderresult_free: (a: number, b: number) => void;
    readonly render_rgba: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly renderresult_height: (a: number) => number;
    readonly renderresult_into_data: (a: number, b: number) => void;
    readonly renderresult_width: (a: number) => number;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
    readonly __wbindgen_export: (a: number, b: number) => number;
    readonly __wbindgen_export2: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_export3: (a: number, b: number, c: number) => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
