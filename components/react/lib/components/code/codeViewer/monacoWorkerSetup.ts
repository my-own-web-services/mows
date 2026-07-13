// Monaco worker bootstrap — isolated in its own dynamically-imported module
// so that the `?worker` imports (and the asset files they emit) only appear
// in the lazily-loaded module graph. Consumer builds that tree-shake away
// CodeViewer / MonacoCodeEditor will not emit these worker files as orphan
// assets, because the `new URL(...)` references are never reachable from the
// eager bundle.
//
// CSP compliance: Vite's `?worker` suffix produces a constructor that builds
// a Worker from a same-origin chunk (`worker-src 'self'`). We must NOT use a
// CDN URL or an inline blob here.
//
// This module is imported dynamically by MonacoCodeEditor.tsx. Do not import
// it statically from any module that is in the eager bundle.

import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import JsonWorker from "monaco-editor/esm/vs/language/json/json.worker?worker";
import type * as monaco from "monaco-editor";

// We type the global hook through Monaco's own `Environment` interface so a
// future Monaco upgrade that reshapes the contract fails to compile rather
// than silently mis-wiring workers.
declare global {
    var MonacoEnvironment: monaco.Environment | undefined;
}

/**
 * Idempotent. Sets up `globalThis.MonacoEnvironment` with constructors for
 * the editor and JSON language workers. Must be called before any Monaco
 * editor instance is created.
 */
export const bootstrapMonacoWorkers = (): void => {
    if (globalThis.MonacoEnvironment) return;
    globalThis.MonacoEnvironment = {
        getWorker: (_moduleId: string, label: string) => {
            if (label === `json`) return new JsonWorker();
            return new EditorWorker();
        }
    };
};
