import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderEditedCanvas, renderEditedBlob } from "./renderEdits";

// The test env has no real <canvas>, so we install a tiny software-canvas backed by
// a pixel buffer. It supports the operations the IDENTITY + TONAL bake path uses
// (putImageData / getImageData / drawImage-from-canvas / toBlob). The rotation and
// oriented-crop paths rely on real canvas 2D transforms and stay covered by the
// app's client-render e2e (#107).

class FakeImageData {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    constructor(data: Uint8ClampedArray, width: number, height: number) {
        this.data = data;
        this.width = width;
        this.height = height;
    }
}

class FakeContext {
    canvas: FakeCanvas;
    fillStyle = ``;
    imageSmoothingEnabled = false;
    constructor(canvas: FakeCanvas) {
        this.canvas = canvas;
    }
    putImageData(img: { data: Uint8ClampedArray; width: number; height: number }) {
        this.canvas.buffer = new Uint8ClampedArray(img.data);
    }
    getImageData(_x: number, _y: number, w: number, h: number) {
        return new FakeImageData(new Uint8ClampedArray(this.canvas.buffer), w, h);
    }
    drawImage(src: FakeCanvas) {
        if (src instanceof FakeCanvas) this.canvas.buffer = new Uint8ClampedArray(src.buffer);
    }
    fillRect() {}
    translate() {}
    rotate() {}
    setTransform() {}
}

class FakeCanvas {
    width = 0;
    height = 0;
    buffer = new Uint8ClampedArray(0);
    private ctx: FakeContext | null = null;
    getContext() {
        if (!this.ctx) this.ctx = new FakeContext(this);
        return this.ctx;
    }
    toBlob(cb: (b: Blob | null) => void, type?: string) {
        cb(new Blob([this.buffer], { type: type ?? `image/png` }));
    }
}

let toBlobReturnsNull = false;

beforeEach(() => {
    (globalThis as unknown as { ImageData: typeof FakeImageData }).ImageData = FakeImageData;
    vi.spyOn(document, `createElement`).mockImplementation((tag: string) => {
        if (tag === `canvas`) {
            const c = new FakeCanvas();
            if (toBlobReturnsNull) c.toBlob = (cb: (b: Blob | null) => void) => cb(null);
            return c as unknown as HTMLElement;
        }
        return {} as HTMLElement;
    });
});

afterEach(() => {
    vi.restoreAllMocks();
    toBlobReturnsNull = false;
});

const solid = (w: number, h: number, rgb: [number, number, number]): FakeImageData => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
        data[i * 4] = rgb[0];
        data[i * 4 + 1] = rgb[1];
        data[i * 4 + 2] = rgb[2];
        data[i * 4 + 3] = 255;
    }
    return new FakeImageData(data, w, h);
};

const readPixel = (canvas: HTMLCanvasElement, x: number, y: number): [number, number, number] => {
    const data = (canvas as unknown as FakeCanvas).buffer;
    const w = (canvas as unknown as FakeCanvas).width || 4;
    const i = (y * w + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
};

describe(`renderEditedCanvas`, () => {
    it(`identity edits round-trip the source pixels unchanged`, () => {
        const src = solid(4, 4, [80, 120, 200]) as unknown as ImageData;
        const out = renderEditedCanvas(src, {});
        expect(readPixel(out, 1, 1)).toEqual([80, 120, 200]);
    });

    it(`a positive exposure brightens every channel (wires the tonal pass)`, () => {
        const src = solid(4, 4, [100, 100, 100]) as unknown as ImageData;
        const out = renderEditedCanvas(src, { exposure: 0.5 });
        const [r] = readPixel(out, 1, 1);
        // exposure 0.5 → 100/255 * 1.5 ≈ 0.588 → ~150; markedly brighter than 100.
        expect(r).toBeGreaterThan(120);
    });
});

describe(`renderEditedBlob`, () => {
    it(`resolves to a Blob of the requested mime`, async () => {
        const src = solid(4, 4, [10, 20, 30]) as unknown as ImageData;
        const blob = await renderEditedBlob(src, {}, `image/jpeg`, 0.9);
        expect(blob).toBeInstanceOf(Blob);
        expect(blob.type).toBe(`image/jpeg`);
    });

    it(`rejects when the canvas cannot encode (toBlob returns null)`, async () => {
        toBlobReturnsNull = true;
        const src = solid(4, 4, [0, 0, 0]) as unknown as ImageData;
        await expect(renderEditedBlob(src, {})).rejects.toThrow(/toBlob returned null/);
    });
});
