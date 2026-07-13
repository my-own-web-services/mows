import { describe, it, expect, beforeEach } from "vitest";
import {
    acquireEditEngine,
    releaseEditEngine,
    getEditEngineRefCount,
    isEditEngineSourceCurrent,
    disposeEditEngine,
} from "./editEngineClient";

describe(`editEngineClient lifecycle`, () => {
    beforeEach(() => {
        // Reset refcount to a known-zero baseline (release is clamped at 0).
        for (let i = 0; i < 8; i++) releaseEditEngine();
    });

    it(`refcounts live instances and only disposes on the last release (#244)`, () => {
        acquireEditEngine();
        acquireEditEngine();
        expect(getEditEngineRefCount()).toBe(2);
        releaseEditEngine();
        expect(getEditEngineRefCount()).toBe(1);
        releaseEditEngine();
        expect(getEditEngineRefCount()).toBe(0);
    });

    it(`never drops the refcount below zero`, () => {
        releaseEditEngine();
        releaseEditEngine();
        expect(getEditEngineRefCount()).toBe(0);
    });

    it(`treats null / zero / unknown source tokens as not current (#237)`, () => {
        disposeEditEngine();
        expect(isEditEngineSourceCurrent(null)).toBe(false);
        expect(isEditEngineSourceCurrent(undefined)).toBe(false);
        expect(isEditEngineSourceCurrent(0)).toBe(false);
        // No source has been uploaded (worker unavailable in jsdom), so any token is stale.
        expect(isEditEngineSourceCurrent(1)).toBe(false);
        expect(isEditEngineSourceCurrent(42)).toBe(false);
    });
});
