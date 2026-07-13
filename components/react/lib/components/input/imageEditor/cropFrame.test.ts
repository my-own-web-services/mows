import { describe, it, expect } from "vitest";
import {
    type CropRect,
    CROP_MIN,
    clampCrop,
    ratioToNorm,
    aspectCrop,
    resizeCrop,
    moveCrop,
    cropHitTest,
    cropCursor,
    isFullCrop,
    fullCrop,
} from "./cropFrame";

const SQUARE = { w: 100, h: 100 };
const WIDE = { w: 200, h: 100 };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

describe(`clampCrop`, () => {
    it(`keeps a crop inside the image`, () => {
        const c = clampCrop({ x: -0.2, y: 0.8, w: 0.5, h: 0.5 });
        expect(c.x).toBe(0);
        expect(c.y + c.h).toBeLessThanOrEqual(1 + 1e-9);
        expect(c.y).toBeCloseTo(0.5, 6); // pushed up so h=0.5 fits
    });
    it(`enforces the minimum size`, () => {
        const c = clampCrop({ x: 0.4, y: 0.4, w: 0.001, h: 0.001 });
        expect(c.w).toBe(CROP_MIN);
        expect(c.h).toBe(CROP_MIN);
    });
});

describe(`ratioToNorm`, () => {
    it(`is identity-ish for a square image`, () => {
        expect(ratioToNorm(1, 1, SQUARE)).toBeCloseTo(1, 9);
        expect(ratioToNorm(16, 9, SQUARE)).toBeCloseTo(16 / 9, 9);
    });
    it(`accounts for image aspect: 1:1 visual on a 2:1 image is 0.5 normalised`, () => {
        // A visually square crop on a 200×100 image spans half the normalised width.
        expect(ratioToNorm(1, 1, WIDE)).toBeCloseTo(0.5, 9);
    });
});

describe(`resizeCrop (free)`, () => {
    const base: CropRect = { x: 0.2, y: 0.2, w: 0.6, h: 0.6 };
    it(`drags the east edge in, keeping x/y/h`, () => {
        const c = resizeCrop(base, `e`, { x: 0.6, y: 0.5 }, null);
        expect(near(c.x, 0.2)).toBe(true);
        expect(near(c.y, 0.2)).toBe(true);
        expect(near(c.h, 0.6)).toBe(true);
        expect(near(c.w, 0.4)).toBe(true);
    });
    it(`never leaves the image when dragged past the edge`, () => {
        const c = resizeCrop(base, `se`, { x: 1.5, y: 1.5 }, null);
        expect(c.x + c.w).toBeLessThanOrEqual(1 + 1e-9);
        expect(c.y + c.h).toBeLessThanOrEqual(1 + 1e-9);
    });
    it(`clamps to the minimum instead of inverting`, () => {
        const c = resizeCrop(base, `e`, { x: 0.0, y: 0.5 }, null);
        expect(c.w).toBeGreaterThanOrEqual(CROP_MIN - 1e-9);
        expect(near(c.x, 0.2)).toBe(true); // west edge (anchor) unchanged
    });
});

describe(`resizeCrop (aspect-locked)`, () => {
    it(`keeps the visual ratio while dragging a corner`, () => {
        const ratio = ratioToNorm(2, 1, SQUARE); // 2:1 → normalised 2.0 on a square
        const base: CropRect = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };
        const c = resizeCrop(base, `se`, { x: 0.9, y: 0.9 }, ratio);
        expect(c.w / c.h).toBeCloseTo(2, 4);
        // The opposite (nw) corner stayed put.
        expect(near(c.x, 0.2)).toBe(true);
        expect(near(c.y, 0.2)).toBe(true);
    });
    it(`a side drag preserves the ratio too`, () => {
        const ratio = ratioToNorm(1, 1, SQUARE);
        const base: CropRect = { x: 0.3, y: 0.3, w: 0.3, h: 0.3 };
        const c = resizeCrop(base, `e`, { x: 0.8, y: 0.45 }, ratio);
        expect(c.w / c.h).toBeCloseTo(1, 4);
    });
});

describe(`aspectCrop`, () => {
    it(`reshapes to the ratio, centred on the current centre`, () => {
        const base: CropRect = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
        const ratio = ratioToNorm(2, 1, SQUARE);
        const c = aspectCrop(base, ratio);
        expect(c.w / c.h).toBeCloseTo(2, 4);
        expect(c.x + c.w / 2).toBeCloseTo(0.5, 4); // centre preserved
        expect(c.y + c.h / 2).toBeCloseTo(0.5, 4);
    });
});

describe(`moveCrop`, () => {
    it(`shifts and clamps to the bounds`, () => {
        const c = moveCrop({ x: 0.7, y: 0.7, w: 0.4, h: 0.4 }, 0.5, 0.5);
        expect(c.x + c.w).toBeLessThanOrEqual(1 + 1e-9);
        expect(c.y + c.h).toBeLessThanOrEqual(1 + 1e-9);
        expect(near(c.w, 0.4)).toBe(true);
    });
});

describe(`cropHitTest + cursor`, () => {
    const c: CropRect = { x: 0.3, y: 0.3, w: 0.4, h: 0.4 };
    it(`detects corners, sides, body, and outside`, () => {
        expect(cropHitTest(c, { x: 0.3, y: 0.3 }, SQUARE, 8)).toBe(`nw`);
        expect(cropHitTest(c, { x: 0.7, y: 0.5 }, SQUARE, 8)).toBe(`e`);
        expect(cropHitTest(c, { x: 0.5, y: 0.5 }, SQUARE, 8)).toBe(`body`);
        expect(cropHitTest(c, { x: 0.05, y: 0.05 }, SQUARE, 8)).toBe(null);
    });
    it(`maps handles to the right cursors`, () => {
        expect(cropCursor(`nw`)).toBe(`nwse-resize`);
        expect(cropCursor(`ne`)).toBe(`nesw-resize`);
        expect(cropCursor(`e`)).toBe(`ew-resize`);
        expect(cropCursor(`n`)).toBe(`ns-resize`);
        expect(cropCursor(`body`)).toBe(`move`);
    });
});

describe(`isFullCrop / fullCrop`, () => {
    it(`recognises the identity crop`, () => {
        expect(isFullCrop(fullCrop())).toBe(true);
        expect(isFullCrop(null)).toBe(true);
        expect(isFullCrop({ x: 0.1, y: 0, w: 0.8, h: 1 })).toBe(false);
    });
});
