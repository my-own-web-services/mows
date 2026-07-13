import { describe, expect, it } from "vitest";

import type { BackgroundImage, Vec2 } from "../types";
import { applyCalibration, backgroundToWorld, metresPerPixel } from "./calibration";

const bg = (over: Partial<BackgroundImage> = {}): BackgroundImage => ({
    src: `trace.png`,
    metresPerPixel: 0.05,
    origin: [3, 7],
    rotationDeg: 0,
    opacity: 1,
    ...over
});

describe(`metresPerPixel`, () => {
    it(`derives the scale from pixel distance and real distance`, () => {
        expect(metresPerPixel([0, 0], [100, 0], 2)).toBeCloseTo(0.02, 9);
    });

    it(`returns null for coincident points`, () => {
        expect(metresPerPixel([10, 10], [10, 10], 5)).toBeNull();
    });

    it(`returns null for a non-positive or non-finite distance`, () => {
        expect(metresPerPixel([0, 0], [100, 0], 0)).toBeNull();
        expect(metresPerPixel([0, 0], [100, 0], -3)).toBeNull();
        expect(metresPerPixel([0, 0], [100, 0], Number.NaN)).toBeNull();
    });
});

describe(`backgroundToWorld`, () => {
    const roundTrip = (image: BackgroundImage, fallback: number, p: Vec2) => {
        const t = backgroundToWorld(image, fallback);
        const back = t.toImage(t.toWorld(p));
        expect(back[0]).toBeCloseTo(p[0], 9);
        expect(back[1]).toBeCloseTo(p[1], 9);
    };

    it(`round-trips toWorld ∘ toImage at rotation 0`, () => {
        roundTrip(bg({ rotationDeg: 0 }), 0.1, [100, 200]);
    });

    it(`round-trips at rotation 90 with a non-zero origin`, () => {
        roundTrip(bg({ rotationDeg: 90, origin: [12, -4] }), 0.1, [100, 200]);
    });

    it(`uses the fallback scale while uncalibrated`, () => {
        const t = backgroundToWorld(
            bg({ metresPerPixel: null, origin: [0, 0], rotationDeg: 0 }),
            0.1
        );
        expect(t.metresPerPixel).toBe(0.1);
        expect(t.toWorld([10, 0])).toEqual([1, 0]);
    });
});

describe(`applyCalibration`, () => {
    it(`sets the new scale and keeps the measured midpoint's world position (rotation 0)`, () => {
        const image = bg({ metresPerPixel: 0.05, origin: [3, 7], rotationDeg: 0 });
        const aPx: Vec2 = [0, 0];
        const bPx: Vec2 = [200, 0];
        const midPx: Vec2 = [(aPx[0] + bPx[0]) / 2, (aPx[1] + bPx[1]) / 2];
        const before = backgroundToWorld(image, 0.1).toWorld(midPx);
        const result = applyCalibration(image, aPx, bPx, 6, 0.1);
        expect(result).not.toBeNull();
        expect(result!.metresPerPixel).toBeCloseTo(0.03, 9);
        const after = backgroundToWorld(result!, 0.1).toWorld(midPx);
        expect(after[0]).toBeCloseTo(before[0], 9);
        expect(after[1]).toBeCloseTo(before[1], 9);
    });

    it(`keeps the measured midpoint's world position (rotation 30, uncalibrated → fallback)`, () => {
        const image = bg({
            metresPerPixel: null,
            origin: [5, -2],
            rotationDeg: 30
        });
        const aPx: Vec2 = [40, 10];
        const bPx: Vec2 = [140, 10];
        const midPx: Vec2 = [(aPx[0] + bPx[0]) / 2, (aPx[1] + bPx[1]) / 2];
        const before = backgroundToWorld(image, 0.1).toWorld(midPx);
        const result = applyCalibration(image, aPx, bPx, 3, 0.1);
        expect(result).not.toBeNull();
        const after = backgroundToWorld(result!, 0.1).toWorld(midPx);
        expect(after[0]).toBeCloseTo(before[0], 9);
        expect(after[1]).toBeCloseTo(before[1], 9);
    });

    it(`returns null for degenerate input`, () => {
        expect(applyCalibration(bg(), [10, 10], [10, 10], 5, 0.1)).toBeNull();
        expect(applyCalibration(bg(), [0, 0], [100, 0], 0, 0.1)).toBeNull();
        expect(applyCalibration(bg(), [0, 0], [100, 0], -5, 0.1)).toBeNull();
    });

    it(`does not mutate the original background`, () => {
        const image = bg({ metresPerPixel: 0.05, origin: [3, 7] });
        applyCalibration(image, [0, 0], [200, 0], 6, 0.1);
        expect(image.metresPerPixel).toBe(0.05);
        expect(image.origin).toEqual([3, 7]);
    });
});
