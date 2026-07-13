import { describe, expect, it } from "vitest";
import {
    applyToneAdjustments,
    applyAdjustmentsToImageData,
    applyCensorRegion,
    applyBrushStroke,
    applyHealSpot,
    computeAutoStraightenAngle,
    coverScaleForRotation,
    fillBlackRect,
    boxBlurRect,
    revealSpotsHighPass,
} from "./imageEditHelpers";

/** Sinusoidal stripe pattern tilted by `thetaDeg` (screen coords, y-down).
 *  At theta=0 the stripes are horizontal. computeAutoStraightenAngle should
 *  recover ≈ theta as the levelling correction (see its derivation). */
const stripeImage = (W: number, H: number, thetaDeg: number, period = 16): ImageData => {
    const data = new Uint8ClampedArray(W * H * 4);
    const th = (thetaDeg * Math.PI) / 180;
    const s = Math.sin(th);
    const c = Math.cos(th);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const u = x * s + y * c;
            const v = Math.round(128 + 110 * Math.sin((2 * Math.PI * u) / period));
            const i = (y * W + x) * 4;
            data[i] = v;
            data[i + 1] = v;
            data[i + 2] = v;
            data[i + 3] = 255;
        }
    }
    return { data, width: W, height: H, colorSpace: `srgb` } as unknown as ImageData;
}

describe(`applyToneAdjustments`, () => {
    it(`identity: all adjustments 0 preserves the pixel`, () => {
        const [r, g, b] = applyToneAdjustments(0.5, 0.5, 0.5, 0, 0, 0);
        expect(r).toBeCloseTo(0.5, 10);
        expect(g).toBeCloseTo(0.5, 10);
        expect(b).toBeCloseTo(0.5, 10);
    });

    it(`exposure doubles brightness at +1`, () => {
        const [r, g, b] = applyToneAdjustments(0.4, 0.4, 0.4, 1, 0, 0);
        // 0.4 * (1+1) = 0.8
        expect(r).toBeCloseTo(0.8, 10);
        expect(g).toBeCloseTo(0.8, 10);
        expect(b).toBeCloseTo(0.8, 10);
    });

    it(`exposure clamps at 1 for over-bright values`, () => {
        const [r, g, b] = applyToneAdjustments(0.8, 0.8, 0.8, 1, 0, 0);
        // 0.8 * 2 = 1.6 → clamped to 1.0
        expect(r).toBe(1);
        expect(g).toBe(1);
        expect(b).toBe(1);
    });

    it(`exposure clamps at 0 for negative brightness`, () => {
        const [r, g, b] = applyToneAdjustments(0.5, 0.5, 0.5, -2, 0, 0);
        // 0.5 * (1-2) = -0.5 → clamped to 0
        expect(r).toBe(0);
        expect(g).toBe(0);
        expect(b).toBe(0);
    });

    it(`contrast formula: (v-0.5)*(1+c)+0.5`, () => {
        const [r, g, b] = applyToneAdjustments(0.75, 0.75, 0.75, 0, 1, 0);
        // (0.75-0.5)*(1+1)+0.5 = 0.25*2+0.5 = 1.0
        expect(r).toBeCloseTo(1.0, 10);
        expect(g).toBeCloseTo(1.0, 10);
        expect(b).toBeCloseTo(1.0, 10);
    });

    it(`contrast clamps values below 0`, () => {
        const [r, g, b] = applyToneAdjustments(0.25, 0.25, 0.25, 0, 1, 0);
        // (0.25-0.5)*2+0.5 = -0.5+0.5 = 0.0
        expect(r).toBeCloseTo(0.0, 10);
        expect(g).toBeCloseTo(0.0, 10);
        expect(b).toBeCloseTo(0.0, 10);
    });

    it(`saturation: gray of R(1,0,0) = 0.299; s=1 clamps to 1.0`, () => {
        const [r, g, b] = applyToneAdjustments(1, 0, 0, 0, 0, 1);
        // gray = 0.299*1+0.587*0+0.114*0 = 0.299
        // r' = 0.299 + (1-0.299)*2 = 0.299+1.402 = 1.701 → clamped 1.0
        // g' = 0.299 + (0-0.299)*2 = 0.299-0.598 = -0.299 → clamped 0.0
        // b' = 0.299 + (0-0.299)*2 = same as g' → 0.0
        expect(r).toBe(1.0);
        expect(g).toBe(0.0);
        expect(b).toBe(0.0);
    });

    it(`saturation desaturates to gray at s=-1`, () => {
        // With saturation=-1: gray + (v-gray)*(1+(-1)) = gray + (v-gray)*0 = gray
        const [r, g, b] = applyToneAdjustments(1, 0, 0, 0, 0, -1);
        const gray = 0.299 * 1 + 0.587 * 0 + 0.114 * 0; // 0.299
        expect(r).toBeCloseTo(gray, 10);
        expect(g).toBeCloseTo(gray, 10);
        expect(b).toBeCloseTo(gray, 10);
    });

    it(`neutral gray (0.5,0.5,0.5) is invariant to all adjustments`, () => {
        // Saturation of a neutral gray: gray=0.5, v=0.5, so gray+(v-gray)*(1+s)=0.5 for any s
        const [r, g, b] = applyToneAdjustments(0.5, 0.5, 0.5, 0, 0, 1);
        expect(r).toBeCloseTo(0.5, 10);
        expect(g).toBeCloseTo(0.5, 10);
        expect(b).toBeCloseTo(0.5, 10);
    });
});

describe(`applyAdjustmentsToImageData`, () => {
    const makeImageData = (r: number, g: number, b: number): ImageData => {
        const data = new Uint8ClampedArray([r, g, b, 255]);
        return { data, width: 1, height: 1, colorSpace: `srgb` } as unknown as ImageData;
    }

    it(`no-op when all adjustments are zero`, () => {
        const img = makeImageData(128, 64, 32);
        applyAdjustmentsToImageData(img, 0, 0, 0);
        expect(img.data[0]).toBe(128);
        expect(img.data[1]).toBe(64);
        expect(img.data[2]).toBe(32);
    });

    it(`doubles R channel with exposure +1 on 0.4 value`, () => {
        // 102 / 255 ≈ 0.4
        const img = makeImageData(102, 102, 102);
        applyAdjustmentsToImageData(img, 1, 0, 0);
        // 0.4*2 = 0.8 → 204
        expect(img.data[0]).toBeCloseTo(204, -1);
    });

    it(`preserves alpha`, () => {
        const img = makeImageData(100, 100, 100);
        img.data[3] = 200;
        applyAdjustmentsToImageData(img, 1, 0, 0);
        expect(img.data[3]).toBe(200);
    });
});

describe(`fillBlackRect`, () => {
    const makeWhiteImageData = (w: number, h: number): ImageData => {
        const data = new Uint8ClampedArray(w * h * 4).fill(255);
        return { data, width: w, height: h, colorSpace: `srgb` } as unknown as ImageData;
    }

    it(`fills the specified normalised rect with black`, () => {
        // 4x4 white image, fill left half (x=0, y=0, w=0.5, h=1)
        const img = makeWhiteImageData(4, 4);
        fillBlackRect(img, 0, 0, 0.5, 1.0);
        // Pixel (0,0) should be black
        expect(img.data[0]).toBe(0);
        expect(img.data[1]).toBe(0);
        expect(img.data[2]).toBe(0);
        // Pixel (3,0) (right side) should still be white
        const rightIdx = (0 * 4 + 3) * 4;
        expect(img.data[rightIdx]).toBe(255);
    });

    it(`preserves alpha channel`, () => {
        const img = makeWhiteImageData(2, 2);
        img.data[3] = 128;
        fillBlackRect(img, 0, 0, 1, 1);
        expect(img.data[3]).toBe(128);
    });
});

describe(`boxBlurRect`, () => {
    const makeStripedImageData = (w: number, h: number): ImageData => {
        // Alternating black/white columns for easy blur detection
        const data = new Uint8ClampedArray(w * h * 4);
        for (let row = 0; row < h; row++) {
            for (let col = 0; col < w; col++) {
                const v = col % 2 === 0 ? 255 : 0;
                const idx = (row * w + col) * 4;
                data[idx] = v;
                data[idx + 1] = v;
                data[idx + 2] = v;
                data[idx + 3] = 255;
            }
        }
        return { data, width: w, height: h, colorSpace: `srgb` } as unknown as ImageData;
    }

    it(`blurs a rect so pixels are no longer strictly 0 or 255`, () => {
        const img = makeStripedImageData(20, 20);
        boxBlurRect(img, 0, 0, 1, 1, 4);
        // After a radius-4 3-pass blur of 1px stripes, the vast majority of pixels
        // must be intermediate greys — not just a single pixel (a degenerate blur
        // that touched one pixel would pass a `> 0` check).
        const total = img.data.length / 4;
        let inBetween = 0;
        for (let i = 0; i < img.data.length; i += 4) {
            if (img.data[i] > 0 && img.data[i] < 255) inBetween++;
        }
        expect(inBetween).toBeGreaterThan(total / 2);
    });

    it(`does not modify pixels outside the specified rect`, () => {
        const img = makeStripedImageData(10, 10);
        // Save original right-half values
        const rightColBefore = img.data[(0 * 10 + 9) * 4];
        // Blur only left half
        boxBlurRect(img, 0, 0, 0.5, 1.0, 2);
        // Right column, column 9 should be unchanged
        expect(img.data[(0 * 10 + 9) * 4]).toBe(rightColBefore);
    });

    // 🔭-1 regression — must stay byte-identical to the Rust `blur_region` test so the
    // preview matches the published master. A uniform field is the canonical blur
    // invariant; the old `i <= r` seed double-counted one sample and shifted the low
    // edge to ≈(r+2)/(r+1)·V.
    it(`preserves a uniform field exactly (🔭-1)`, () => {
        for (const v of [0, 17, 128, 200, 255]) {
            for (const radius of [1, 2, 3, 5, 9]) {
                const w = 40;
                const h = 30;
                const data = new Uint8ClampedArray(w * h * 4);
                for (let i = 0; i < data.length; i += 4) {
                    data[i] = v;
                    data[i + 1] = v;
                    data[i + 2] = v;
                    data[i + 3] = 255;
                }
                const img = { data, width: w, height: h, colorSpace: `srgb` } as unknown as ImageData;
                boxBlurRect(img, 0, 0, 1, 1, radius);
                for (let i = 0; i < data.length; i += 4) {
                    expect(
                        [data[i], data[i + 1], data[i + 2]],
                        `uniform ${v}, radius ${radius} at byte ${i}`,
                    ).toEqual([v, v, v]);
                }
            }
        }
    });
});

describe(`applyCensorRegion — oriented censor (#118)`, () => {
    const solidImage = (w: number, h: number, r: number, g: number, b: number): ImageData => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let i = 0; i < w * h; i++) {
            data[i * 4] = r;
            data[i * 4 + 1] = g;
            data[i * 4 + 2] = b;
            data[i * 4 + 3] = 255;
        }
        return { data, width: w, height: h, colorSpace: `srgb` } as unknown as ImageData;
    }
    const black = (img: ImageData, x: number, y: number) => {
        const i = (y * img.width + x) * 4;
        return img.data[i] === 0 && img.data[i + 1] === 0 && img.data[i + 2] === 0;
    };

    it(`axis-aligned (rotation 0) matches fillBlackRect`, () => {
        const img = solidImage(100, 100, 200, 100, 50);
        applyCensorRegion(img, { x: 0, y: 0, w: 0.1, h: 0.1, kind: `black` });
        expect(black(img, 5, 5)).toBe(true);
        expect(black(img, 50, 50)).toBe(false);
    });

    it(`a tall rect rotated 90° about its centre transposes (matches Rust)`, () => {
        const img = solidImage(100, 100, 200, 100, 50);
        applyCensorRegion(img, {
            x: 0.45,
            y: 0.3,
            w: 0.1,
            h: 0.4,
            kind: `black`,
            rotation_deg: 90,
        });
        expect(black(img, 50, 50)).toBe(true); // centre
        expect(black(img, 35, 50)).toBe(true); // new horizontal arm
        expect(black(img, 50, 35)).toBe(false); // old vertical arm cleared
    });

    it(`a custom pivot rotation moves the rect to the opposite quadrant`, () => {
        const img = solidImage(100, 100, 120, 120, 120);
        applyCensorRegion(img, {
            x: 0.1,
            y: 0.1,
            w: 0.2,
            h: 0.2,
            kind: `black`,
            rotation_deg: 180,
            pivot: { x: 0.5, y: 0.5 },
        });
        expect(black(img, 80, 80)).toBe(true);
        expect(black(img, 20, 20)).toBe(false);
    });

    it(`blur_strength controls the blur radius (stronger → smoother, #121)`, () => {
        // 200-wide striped image (4px stripes); blur the whole thing.
        const mk = (strength: number): ImageData => {
            const data = new Uint8ClampedArray(200 * 40 * 4);
            for (let y = 0; y < 40; y++)
                for (let x = 0; x < 200; x++) {
                    const v = Math.floor(x / 4) % 2 === 0 ? 0 : 255;
                    const i = (y * 200 + x) * 4;
                    data[i] = data[i + 1] = data[i + 2] = v;
                    data[i + 3] = 255;
                }
            const img = { data, width: 200, height: 40, colorSpace: `srgb` } as unknown as ImageData;
            applyCensorRegion(img, { x: 0, y: 0, w: 1, h: 1, kind: `blur`, blur_strength: strength });
            return img;
        };
        const spread = (img: ImageData) => {
            let mn = 255;
            let mx = 0;
            for (let x = 80; x < 120; x++) {
                const v = img.data[(20 * 200 + x) * 4];
                mn = Math.min(mn, v);
                mx = Math.max(mx, v);
            }
            return mx - mn;
        };
        expect(spread(mk(0.9))).toBeLessThan(spread(mk(0.1)));
    });

    it(`a 45° square censors a diamond (bbox corners stay clear)`, () => {
        const img = solidImage(100, 100, 10, 220, 30);
        applyCensorRegion(img, {
            x: 0.4,
            y: 0.4,
            w: 0.2,
            h: 0.2,
            kind: `black`,
            rotation_deg: 45,
        });
        expect(black(img, 50, 50)).toBe(true); // centre
        expect(black(img, 50, 36)).toBe(true); // diamond tip
        expect(black(img, 36, 36)).toBe(false); // bbox corner outside the diamond
    });

    it(`rotated blur softens inside the rect without touching far pixels`, () => {
        // Striped image so a blur is detectable; rotate so it is genuinely oriented.
        const img = solidImage(60, 60, 0, 0, 0);
        for (let y = 0; y < 60; y++)
            for (let x = 0; x < 60; x++) {
                const v = x % 2 === 0 ? 255 : 0;
                const i = (y * 60 + x) * 4;
                img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
            }
        const farBefore = img.data[(5 * 60 + 5) * 4];
        applyCensorRegion(img, {
            x: 0.35,
            y: 0.35,
            w: 0.3,
            h: 0.3,
            kind: `blur`,
            rotation_deg: 30,
        });
        // A central pixel is now a non-binary (blended) value.
        const ci = (30 * 60 + 30) * 4;
        expect(img.data[ci] > 0 && img.data[ci] < 255).toBe(true);
        // A far corner pixel is untouched.
        expect(img.data[(5 * 60 + 5) * 4]).toBe(farBefore);
    });
});

describe(`applyBrushStroke — feathered brush (#106)`, () => {
    const solidImage = (w: number, h: number, v: number): ImageData => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let i = 0; i < w * h; i++) {
            data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
            data[i * 4 + 3] = 255;
        }
        return { data, width: w, height: h, colorSpace: `srgb` } as unknown as ImageData;
    }
    const at = (img: ImageData, x: number, y: number) => img.data[(y * img.width + x) * 4];

    it(`a black dab is black at centre, grey at the feather edge, clear far away (matches Rust)`, () => {
        const img = solidImage(100, 100, 200);
        applyBrushStroke(img, { points: [[0.5, 0.5]], radius: 0.2, feather: 0.5, kind: `black` });
        expect(at(img, 50, 50)).toBe(0); // centre black
        const edge = at(img, 65, 50); // ~15px out → partial
        expect(edge).toBeGreaterThan(0);
        expect(edge).toBeLessThan(200);
        expect(at(img, 90, 90)).toBe(200); // far untouched
    });

    it(`a multi-point stroke censors along the whole path`, () => {
        const img = solidImage(100, 100, 180);
        applyBrushStroke(img, {
            points: [
                [0.2, 0.5],
                [0.8, 0.5],
            ],
            radius: 0.08,
            feather: 0,
            kind: `black`,
        });
        expect(at(img, 20, 50)).toBe(0);
        expect(at(img, 50, 50)).toBe(0);
        expect(at(img, 80, 50)).toBe(0);
        expect(at(img, 50, 20)).toBe(180); // above the stroke untouched
    });

    it(`a blur brush softens without going fully black`, () => {
        // Checkerboard so a blur is detectable as a mid value.
        const img = solidImage(60, 60, 0);
        for (let y = 0; y < 60; y++)
            for (let x = 0; x < 60; x++) {
                const v = (x + y) % 2 === 0 ? 255 : 0;
                const i = (y * 60 + x) * 4;
                img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
            }
        applyBrushStroke(img, { points: [[0.5, 0.5]], radius: 0.2, feather: 0.2, kind: `blur` });
        const v = at(img, 30, 30);
        expect(v).toBeGreaterThan(0);
        expect(v).toBeLessThan(255);
    });
});

describe(`coverScaleForRotation (#89)`, () => {
    it(`is 1 at zero rotation`, () => {
        expect(coverScaleForRotation(1000, 800, 0)).toBe(1);
    });
    it(`grows with the angle (no empty corners)`, () => {
        const s5 = coverScaleForRotation(1000, 667, 5);
        const s10 = coverScaleForRotation(1000, 667, 10);
        expect(s5).toBeGreaterThan(1);
        expect(s10).toBeGreaterThan(s5);
    });
    it(`is symmetric in the sign of the angle`, () => {
        expect(coverScaleForRotation(1000, 667, 7)).toBeCloseTo(
            coverScaleForRotation(1000, 667, -7),
            10,
        );
    });
});

describe(`computeAutoStraightenAngle (#89)`, () => {
    it(`returns ~0 for a level (horizontal-stripe) image`, () => {
        expect(Math.abs(computeAutoStraightenAngle(stripeImage(256, 192, 0)))).toBeLessThan(1);
    });
    it(`recovers a positive tilt with the correct sign`, () => {
        const a = computeAutoStraightenAngle(stripeImage(256, 192, 6));
        expect(a).toBeGreaterThan(4);
        expect(a).toBeLessThan(8);
    });
    it(`recovers a negative tilt with the correct sign`, () => {
        const a = computeAutoStraightenAngle(stripeImage(256, 192, -6));
        expect(a).toBeLessThan(-4);
        expect(a).toBeGreaterThan(-8);
    });
    it(`clamps to Lightroom's ±15° auto range`, () => {
        const a = computeAutoStraightenAngle(stripeImage(256, 192, 30));
        expect(Math.abs(a)).toBeLessThanOrEqual(15);
    });
    it(`returns 0 for a flat (gradient-free) image`, () => {
        const flat = {
            data: new Uint8ClampedArray(64 * 64 * 4).fill(120),
            width: 64,
            height: 64,
            colorSpace: `srgb`,
        } as unknown as ImageData;
        expect(computeAutoStraightenAngle(flat)).toBe(0);
    });
});

describe(`boxBlurRect edge handling (#154)`, () => {
    const fieldWithRect = (
        W: number,
        H: number,
        rx0: number,
        ry0: number,
        rx1: number,
        ry1: number,
        outside: number,
        inside: number,
    ): ImageData => {
        const data = new Uint8ClampedArray(W * H * 4);
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const i = (y * W + x) * 4;
                const v = x >= rx0 && x < rx1 && y >= ry0 && y < ry1 ? inside : outside;
                data[i] = data[i + 1] = data[i + 2] = v;
                data[i + 3] = 255;
            }
        }
        return { data, width: W, height: H, colorSpace: `srgb` } as unknown as ImageData;
    }

    it(`blurs the rect edge against the REAL surround, not a clamped border`, () => {
        const W = 40;
        const H = 40;
        // A black rect (cols/rows 10..29) on a white field.
        const img = fieldWithRect(W, H, 10, 10, 30, 30, 255, 0);
        boxBlurRect(img, 0.25, 0.25, 0.5, 0.5, 2); // blur the rect, radius 2
        const at = (x: number, y: number) => img.data[(y * W + x) * 4];
        const edge = at(11, 20); // 1px inside the left rect edge → sees the white margin
        const center = at(20, 20); // rect centre → only black around it
        // The edge is lifted toward the surrounding white; the centre stays dark.
        // Without the sampling margin the edge would clamp to the rect's own black
        // border and stay ≈ the centre (the #154 seam/odd-colour bug).
        expect(edge).toBeGreaterThan(center + 20);
    });
});

describe(`applyHealSpot (#157 spot removal / heal)`, () => {
    /** Build a w×h image from a per-pixel colour function. */
    const makeImage = (w: number, h: number, fn: (x: number, y: number) => [number, number, number]): ImageData => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const [r, g, b] = fn(x, y);
                const i = (y * w + x) * 4;
                data[i] = r;
                data[i + 1] = g;
                data[i + 2] = b;
                data[i + 3] = 255;
            }
        }
        return { data, width: w, height: h, colorSpace: `srgb` } as unknown as ImageData;
    }
    const px = (img: ImageData, x: number, y: number, ch = 0) => img.data[(y * img.width + x) * 4 + ch];

    it(`clone removes a spot on a uniform background`, () => {
        const img = makeImage(100, 100, (x, y) => {
            const d = Math.hypot(x - 50, y - 50);
            return d < 10 ? [0, 0, 0] : [120, 120, 120];
        });
        applyHealSpot(img, {
            target: [0.5, 0.5],
            source: [0.5, 0.25],
            radius: 0.14,
            feather: 0.3,
            kind: `clone`,
        });
        expect(px(img, 50, 50)).toBeGreaterThan(100);
        expect(Math.abs(px(img, 50, 50) - 120)).toBeLessThan(20);
    });

    it(`heal is seamless across a brightness gradient (clone is not)`, () => {
        const ramp = (): ImageData =>
            makeImage(100, 100, (x, y) => {
                const d = Math.hypot(x - 50, y - 50);
                if (d < 8) return [0, 0, 0];
                const v = Math.min(255, y * 2);
                return [v, v, v];
            });
        const spot = (kind: string) => ({
            target: [0.5, 0.5],
            source: [0.5, 0.2],
            radius: 0.12,
            feather: 0.2,
            kind,
        });
        const cloned = ramp();
        applyHealSpot(cloned, spot(`clone`));
        const healed = ramp();
        applyHealSpot(healed, spot(`heal`));

        const cc = px(cloned, 50, 50);
        const hc = px(healed, 50, 50);
        expect(cc).toBeGreaterThan(20); // spot gone
        expect(hc).toBeGreaterThan(20);
        expect(cc).toBeLessThan(70); // clone copied the darker source
        expect(Math.abs(hc - 100)).toBeLessThan(22); // heal matches local background ~100
        expect(hc).toBeGreaterThan(cc + 25); // heal markedly closer to surround
    });

    it(`leaves pixels far outside the spot untouched`, () => {
        const img = makeImage(100, 100, () => [90, 140, 200]);
        applyHealSpot(img, { target: [0.5, 0.5], source: [0.2, 0.2], radius: 0.1, feather: 0.3, kind: `heal` });
        // A corner far from the target disc is unchanged.
        expect([px(img, 95, 95, 0), px(img, 95, 95, 1), px(img, 95, 95, 2)]).toEqual([90, 140, 200]);
    });
});

describe(`revealSpotsHighPass (#157 visualize)`, () => {
    const fill = (w: number, h: number, paint: (x: number, y: number) => number): ImageData => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const v = paint(x, y);
                const i = (y * w + x) * 4;
                data[i] = data[i + 1] = data[i + 2] = v;
                data[i + 3] = 255;
            }
        }
        return { data, width: w, height: h, colorSpace: `srgb` } as unknown as ImageData;
    };

    it(`collapses a smooth area to BLACK (greyscale) so spots stand out against it`, () => {
        const img = fill(40, 40, () => 100); // uniform
        revealSpotsHighPass(img);
        // Lightroom-style: a smooth area has no local contrast, so it goes black.
        const a = (20 * 40 + 20) * 4;
        const b = (18 * 40 + 22) * 4;
        expect(img.data[a]).toBeLessThan(8); // flat → black
        expect(Math.abs(img.data[a] - img.data[b])).toBeLessThan(6);
        // Output is greyscale (R === G === B).
        expect(img.data[a]).toBe(img.data[a + 1]);
        expect(img.data[a + 1]).toBe(img.data[a + 2]);
    });

    it(`renders a dust spot as a bright EDGE/ring, with the flat background black`, () => {
        // A dark disc (dust) on a lighter background; the edge — not a filled disc — lights up.
        const img = fill(40, 40, (x, y) => (Math.hypot(x - 20, y - 20) <= 3 ? 60 : 140));
        revealSpotsHighPass(img);
        let maxNearSpot = 0;
        for (let y = 14; y <= 26; y++) {
            for (let x = 14; x <= 26; x++) maxNearSpot = Math.max(maxNearSpot, img.data[(y * 40 + x) * 4]);
        }
        expect(maxNearSpot).toBeGreaterThan(120); // the spot's rim is bright
        expect(img.data[(3 * 40 + 3) * 4]).toBeLessThan(8); // far, flat background → black
    });
});
