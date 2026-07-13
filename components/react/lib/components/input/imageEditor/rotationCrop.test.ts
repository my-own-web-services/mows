import { describe, it, expect } from "vitest";
import { resolveRotationCrop, clampCropWithin } from "./rotationCrop";
import type { CropRect } from "./types";

const cover: CropRect = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };

describe(`resolveRotationCrop`, () => {
    it(`generates the auto cover crop when there was no crop`, () => {
        const r = resolveRotationCrop({ prevCrop: null, lastAutoCrop: null, deg: 5, coverRect: cover });
        expect(r.crop).toEqual(cover);
        expect(r.autoCrop).toEqual(cover);
    });

    it(`replaces its OWN previously-generated auto crop`, () => {
        const oldAuto: CropRect = { x: 0.2, y: 0.2, w: 0.6, h: 0.6 };
        const r = resolveRotationCrop({
            prevCrop: oldAuto,
            lastAutoCrop: oldAuto,
            deg: 5,
            coverRect: cover,
        });
        expect(r.crop).toEqual(cover);
    });

    it(`preserves a user-drawn crop instead of overwriting it (#248)`, () => {
        const userCrop: CropRect = { x: 0.3, y: 0.3, w: 0.4, h: 0.4 };
        const r = resolveRotationCrop({
            prevCrop: userCrop,
            lastAutoCrop: null,
            deg: 5,
            coverRect: cover,
        });
        // The user crop already fits inside the cover rect → kept verbatim.
        expect(r.crop).toEqual(userCrop);
        expect(r.autoCrop).toBeNull();
    });

    it(`clamps a user crop that pokes outside the cover rect into it`, () => {
        const userCrop: CropRect = { x: 0, y: 0, w: 0.5, h: 0.5 };
        const r = resolveRotationCrop({
            prevCrop: userCrop,
            lastAutoCrop: null,
            deg: 5,
            coverRect: cover,
        });
        expect(r.crop!.x).toBeGreaterThanOrEqual(cover.x - 1e-9);
        expect(r.crop!.y).toBeGreaterThanOrEqual(cover.y - 1e-9);
        expect(r.crop!.x + r.crop!.w).toBeLessThanOrEqual(cover.x + cover.w + 1e-9);
    });

    it(`does NOT delete a user crop when the angle returns to 0 (#248 data loss)`, () => {
        const userCrop: CropRect = { x: 0.3, y: 0.3, w: 0.4, h: 0.4 };
        const r = resolveRotationCrop({
            prevCrop: userCrop,
            lastAutoCrop: null,
            deg: 0,
            coverRect: null,
        });
        expect(r.crop).toEqual(userCrop);
        expect(r.autoCrop).toBeNull();
    });

    it(`clears its own auto crop when the angle returns to 0`, () => {
        const auto: CropRect = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
        const r = resolveRotationCrop({
            prevCrop: auto,
            lastAutoCrop: auto,
            deg: 0,
            coverRect: null,
        });
        expect(r.crop).toBeNull();
        expect(r.autoCrop).toBeNull();
    });

    it(`preserves a rotated user crop verbatim`, () => {
        const rotated: CropRect = { x: 0.3, y: 0.3, w: 0.4, h: 0.4, rotation_deg: 10 };
        const r = resolveRotationCrop({
            prevCrop: rotated,
            lastAutoCrop: null,
            deg: 5,
            coverRect: cover,
        });
        expect(r.crop).toEqual(rotated);
    });
});

describe(`clampCropWithin`, () => {
    it(`leaves an inside crop untouched`, () => {
        const inside: CropRect = { x: 0.3, y: 0.3, w: 0.2, h: 0.2 };
        expect(clampCropWithin(inside, cover)).toEqual(inside);
    });
});
