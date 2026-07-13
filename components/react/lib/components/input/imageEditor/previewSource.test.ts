import { describe, expect, it } from "vitest";
import { PREVIEW_BASE_EDGE, derivePreviewSource, previewEdgeForZoom } from "./previewSource";

describe(`previewEdgeForZoom`, () => {
    const SOURCE_LONG = 7952; // Sony A7R2 long edge (42 MP)

    it(`bakes a small fit-zoom preview (the performance win)`, () => {
        // At fit-zoom the preview is the base edge — ~15× fewer pixels than 42 MP.
        expect(previewEdgeForZoom(SOURCE_LONG, 1)).toBe(PREVIEW_BASE_EDGE);
        expect(previewEdgeForZoom(SOURCE_LONG, 0.5)).toBe(PREVIEW_BASE_EDGE);
        expect(previewEdgeForZoom(SOURCE_LONG, 0.25)).toBe(PREVIEW_BASE_EDGE);
    });

    it(`grows in discrete tiers as the user zooms in (stays sharp)`, () => {
        // A very large source so no tier clamps to it — exercises the tier math itself.
        const HUGE = 100_000;
        expect(previewEdgeForZoom(HUGE, 1.5)).toBe(PREVIEW_BASE_EDGE * 2);
        expect(previewEdgeForZoom(HUGE, 2)).toBe(PREVIEW_BASE_EDGE * 2);
        expect(previewEdgeForZoom(HUGE, 3)).toBe(PREVIEW_BASE_EDGE * 4);
        expect(previewEdgeForZoom(HUGE, 4)).toBe(PREVIEW_BASE_EDGE * 4);
        expect(previewEdgeForZoom(HUGE, 6)).toBe(PREVIEW_BASE_EDGE * 8);
    });

    it(`never exceeds the source resolution (no upscaling, no quality loss)`, () => {
        // On a 7952 px source the ×4 (8192) and ×8 (16384) tiers exceed the source, so
        // they collapse to 7952 → the source itself, pixel-identical to before.
        expect(previewEdgeForZoom(SOURCE_LONG, 3)).toBe(SOURCE_LONG);
        expect(previewEdgeForZoom(SOURCE_LONG, 4)).toBe(SOURCE_LONG);
        expect(previewEdgeForZoom(SOURCE_LONG, 8)).toBe(SOURCE_LONG);
        expect(previewEdgeForZoom(SOURCE_LONG, 20)).toBe(SOURCE_LONG);
    });

    it(`is monotonic in zoom (more zoom never reduces detail)`, () => {
        let prev = 0;
        for (const z of [0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8]) {
            const edge = previewEdgeForZoom(SOURCE_LONG, z);
            expect(edge).toBeGreaterThanOrEqual(prev);
            prev = edge;
        }
    });

    it(`a small source is never upscaled (preview == source at every zoom)`, () => {
        const small = 1500;
        for (const z of [1, 2, 4, 8]) expect(previewEdgeForZoom(small, z)).toBe(small);
    });
});

describe(`derivePreviewSource`, () => {
    it(`returns the SAME ImageData (no copy) when it already fits`, () => {
        const data = new Uint8ClampedArray(4 * 4 * 4); // 4×4 RGBA
        const img = { data, width: 4, height: 4 } as ImageData;
        // 4 px long edge ≤ any sane maxEdge → identity, comparable by reference.
        expect(derivePreviewSource(img, PREVIEW_BASE_EDGE)).toBe(img);
        expect(derivePreviewSource(img, 4)).toBe(img);
    });
});
