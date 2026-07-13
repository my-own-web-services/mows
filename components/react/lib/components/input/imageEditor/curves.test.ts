import { describe, expect, it } from "vitest";
import { curvesFromArrays, curvesToArrays, MAX_CURVE_POINTS } from "./curves";

describe(`curvesFromArrays`, () => {
    it(`returns the identity for null / undefined input on every channel`, () => {
        const mows = curvesFromArrays(null);
        // The default identity curve is the diagonal (0,0)..(1,1).
        for (const ch of [`rgb`, `r`, `g`, `b`] as const) {
            expect(mows[ch][0]).toEqual({ x: 0, y: 0 });
            expect(mows[ch][mows[ch].length - 1]).toEqual({ x: 1, y: 1 });
        }
    });

    it(`falls back to the identity for an empty channel array`, () => {
        const mows = curvesFromArrays({ rgb: [], r: [[0, 0], [1, 1]] });
        // Empty rgb → identity; explicit r is converted.
        expect(mows.rgb[0]).toEqual({ x: 0, y: 0 });
        expect(mows.r).toEqual([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    });

    it(`converts in-range [0,1] points to {x,y} objects`, () => {
        const mows = curvesFromArrays({ rgb: [[0, 0], [0.5, 0.6], [1, 1]] });
        expect(mows.rgb).toEqual([
            { x: 0, y: 0 },
            { x: 0.5, y: 0.6 },
            { x: 1, y: 1 },
        ]);
    });

    it(`caps an adversarially long channel at MAX_CURVE_POINTS (SECURITY-2)`, () => {
        const huge = Array.from({ length: MAX_CURVE_POINTS + 5000 }, (_, i) => [i / 1e6, i / 1e6]);
        const mows = curvesFromArrays({ rgb: huge });
        expect(mows.rgb.length).toBe(MAX_CURVE_POINTS);
    });
});

describe(`curvesToArrays`, () => {
    it(`round-trips realistic normalised points back to number[][]`, () => {
        const api = { rgb: [[0, 0], [0.5, 0.6], [1, 1]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]] };
        const back = curvesToArrays(curvesFromArrays(api));
        expect(back.rgb).toEqual([[0, 0], [0.5, 0.6], [1, 1]]);
        expect(back.r).toEqual([[0, 0], [1, 1]]);
    });
});
