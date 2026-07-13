import { describe, it, expect } from "vitest";
import { detectDustSpots } from "./dustDetect";

/** Paint a smooth grey RGBA canvas and stamp achromatic dark Gaussian "dust" blobs at the
 *  given normalised centres. Returns the buffer + the planted centres. */
const makeDustImage = (
    w: number,
    h: number,
    centres: [number, number][],
    depth: number,
    sigma: number,
): Uint8ClampedArray => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
        data[i * 4] = 178;
        data[i * 4 + 1] = 178;
        data[i * 4 + 2] = 178;
        data[i * 4 + 3] = 255;
    }
    const rad = Math.ceil(sigma * 3);
    for (const [nx, ny] of centres) {
        const cx = Math.round(nx * w);
        const cy = Math.round(ny * h);
        for (let dy = -rad; dy <= rad; dy++) {
            for (let dx = -rad; dx <= rad; dx++) {
                const x = cx + dx;
                const y = cy + dy;
                if (x < 0 || y < 0 || x >= w || y >= h) continue;
                const g = depth * Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
                const i = (y * w + x) * 4;
                data[i] = Math.max(0, data[i]! - g); // achromatic: darken R, G AND B equally
                data[i + 1] = Math.max(0, data[i + 1]! - g);
                data[i + 2] = Math.max(0, data[i + 2]! - g);
            }
        }
    }
    return data;
};

describe(`detectDustSpots`, () => {
    // Well-spaced (> NMS distance) so each is its own detection, away from the border band.
    const planted: [number, number][] = [
        [0.25, 0.22],
        [0.7, 0.2],
        [0.5, 0.45],
        [0.22, 0.7],
        [0.78, 0.72],
        [0.45, 0.78],
    ];
    const w = 700;
    const h = 460;

    it(`finds every planted achromatic dark dust blob on a smooth sky`, () => {
        const data = makeDustImage(w, h, planted, 16, 2.6);
        const spots = detectDustSpots(data, w, h);
        for (const [nx, ny] of planted) {
            const found = spots.some((s) => Math.hypot((s.x - nx) * w, (s.y - ny) * h) < 12);
            expect(found, `planted blob at ${(nx * 100).toFixed(0)}%,${(ny * 100).toFixed(0)}%`).toBe(true);
        }
    });

    it(`reports no spots on a clean, dust-free sky`, () => {
        const data = makeDustImage(w, h, [], 0, 1);
        expect(detectDustSpots(data, w, h).length).toBe(0);
    });

    it(`returns normalised coordinates and a positive radius`, () => {
        const data = makeDustImage(w, h, [[0.5, 0.5]], 16, 2.6);
        const spots = detectDustSpots(data, w, h);
        expect(spots.length).toBeGreaterThan(0);
        for (const s of spots) {
            expect(s.x).toBeGreaterThanOrEqual(0);
            expect(s.x).toBeLessThanOrEqual(1);
            expect(s.y).toBeGreaterThanOrEqual(0);
            expect(s.y).toBeLessThanOrEqual(1);
            expect(s.radius).toBeGreaterThan(0);
        }
    });
});
