import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bootstrapMonacoWorkers } from "./monacoWorkerSetup";

// The actual Worker constructors produced by Vite's `?worker` import are
// unavailable in jsdom. monacoWorkerSetup is tested at the module boundary:
// we verify that `bootstrapMonacoWorkers` installs `MonacoEnvironment` and
// that subsequent calls are idempotent (no-ops).

describe(`bootstrapMonacoWorkers`, () => {
    let savedEnv: typeof globalThis.MonacoEnvironment;

    beforeEach(() => {
        savedEnv = globalThis.MonacoEnvironment;
        // Start each test with no environment so bootstrap always runs.
        globalThis.MonacoEnvironment = undefined;
    });

    afterEach(() => {
        // Restore whatever was there before the test.
        globalThis.MonacoEnvironment = savedEnv;
    });

    it(`installs MonacoEnvironment when none is present`, () => {
        bootstrapMonacoWorkers();
        expect(globalThis.MonacoEnvironment).toBeDefined();
        expect(typeof globalThis.MonacoEnvironment?.getWorker).toBe(`function`);
    });

    it(`is idempotent — does not overwrite an existing MonacoEnvironment`, () => {
        const sentinel = { getWorker: () => { throw new Error(`sentinel`); } };
        globalThis.MonacoEnvironment = sentinel as unknown as typeof globalThis.MonacoEnvironment;
        bootstrapMonacoWorkers();
        // Should still be the sentinel, not the one from bootstrapMonacoWorkers.
        expect(globalThis.MonacoEnvironment).toBe(sentinel);
    });
});
