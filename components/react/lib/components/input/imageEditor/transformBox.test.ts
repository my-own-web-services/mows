import { describe, it, expect } from "vitest";
import {
    type OrientedBox,
    type Dims,
    type Pt,
    rotateAround,
    worldHandlePoint,
    worldCorners,
    hitTest,
    resizeBox,
    rotateBox,
    angleAround,
    moveBox,
    movePivot,
    handleCursor,
    boxCenter,
    boxPivot,
} from "./transformBox";

const SQUARE: Dims = { w: 100, h: 100 };
const WIDE: Dims = { w: 200, h: 100 };
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;
const ptNear = (a: Pt, b: Pt, eps = 1e-9) => near(a.x, b.x, eps) && near(a.y, b.y, eps);

const box = (partial: Partial<OrientedBox> = {}): OrientedBox => {
    return { x: 0.4, y: 0.4, w: 0.2, h: 0.2, rotation: 0, pivot: null, ...partial };
}

describe(`rotateAround`, () => {
    it(`is identity at 0°`, () => {
        const p = { x: 0.3, y: 0.7 };
        expect(ptNear(rotateAround(p, { x: 0.5, y: 0.5 }, 0, SQUARE), p)).toBe(true);
    });

    it(`rotates 90° clockwise about centre (square space)`, () => {
        // A point to the RIGHT of centre goes to BELOW centre (screen y-down, CW).
        const out = rotateAround({ x: 0.7, y: 0.5 }, { x: 0.5, y: 0.5 }, 90, SQUARE);
        expect(ptNear(out, { x: 0.5, y: 0.7 }, 1e-9)).toBe(true);
    });

    it(`is aspect-correct: a visual quarter-turn in a 2:1 space`, () => {
        // In a 200×100 space, a point 0.1 to the right of centre is 20px right;
        // a 90° turn puts it 20px below centre = 0.2 in normalised-y.
        const out = rotateAround({ x: 0.6, y: 0.5 }, { x: 0.5, y: 0.5 }, 90, WIDE);
        expect(ptNear(out, { x: 0.5, y: 0.7 }, 1e-9)).toBe(true);
    });

    it(`round-trips with the inverse angle`, () => {
        const p = { x: 0.21, y: 0.83 };
        const piv = { x: 0.55, y: 0.42 };
        const r = rotateAround(p, piv, 37, WIDE);
        const back = rotateAround(r, piv, -37, WIDE);
        expect(ptNear(back, p, 1e-9)).toBe(true);
    });
});

describe(`handle points`, () => {
    it(`worldHandlePoint equals the local point when rotation is 0`, () => {
        const b = box();
        expect(ptNear(worldHandlePoint(b, `nw`, SQUARE), { x: 0.4, y: 0.4 })).toBe(true);
        expect(ptNear(worldHandlePoint(b, `se`, SQUARE), { x: 0.6, y: 0.6 })).toBe(true);
        expect(ptNear(worldHandlePoint(b, `e`, SQUARE), { x: 0.6, y: 0.5 })).toBe(true);
    });

    it(`default pivot is the centre`, () => {
        const b = box();
        expect(ptNear(boxPivot(b), boxCenter(b))).toBe(true);
    });

    it(`rotating 90° about centre transposes the corners`, () => {
        const b = box({ rotation: 90 });
        // nw (0.4,0.4) about centre (0.5,0.5): delta (-0.1,-0.1) → CW90 → (0.1,-0.1) → (0.6,0.4)
        expect(ptNear(worldHandlePoint(b, `nw`, SQUARE), { x: 0.6, y: 0.4 }, 1e-9)).toBe(true);
    });
});

describe(`hitTest`, () => {
    const opts = { handleTolPx: 10, rotateMarginPx: 24 };

    it(`detects a corner, a side, the body, the rotate band, and the outside`, () => {
        // 40px box + tight tolerances so each zone has a clear sample point.
        const o = { handleTolPx: 6, rotateMarginPx: 16 };
        const b = box({ x: 0.3, y: 0.3, w: 0.4, h: 0.4 });
        expect(hitTest(b, { x: 0.3, y: 0.3 }, SQUARE, o)).toBe(`nw`);
        expect(hitTest(b, { x: 0.7, y: 0.5 }, SQUARE, o)).toBe(`e`);
        // Exact centre = the default pivot handle.
        expect(hitTest(b, { x: 0.5, y: 0.5 }, SQUARE, o)).toBe(`pivot`);
        // Interior but away from every handle → body (move).
        expect(hitTest(b, { x: 0.42, y: 0.45 }, SQUARE, o)).toBe(`body`);
        // ~7px outside the right edge, clear of the 'e' handle → rotate band.
        expect(hitTest(b, { x: 0.77, y: 0.5 }, SQUARE, o)).toBe(`rotate`);
        // Beyond the rotate band → nothing.
        expect(hitTest(b, { x: 0.9, y: 0.5 }, SQUARE, o)).toBe(null);
    });

    it(`hit-tests in the ROTATED frame (corner follows the rotation)`, () => {
        const b = box({ rotation: 90 });
        // After a 90° turn the local 'nw' corner is at world (0.6,0.4).
        expect(hitTest(b, { x: 0.6, y: 0.4 }, SQUARE, opts)).toBe(`nw`);
        // The un-rotated nw position (0.4,0.4) is now a side/rotate zone, not 'nw'.
        expect(hitTest(b, { x: 0.4, y: 0.4 }, SQUARE, opts)).not.toBe(`nw`);
    });
});

describe(`resizeBox`, () => {
    it(`drags the east edge out, keeping x/y/h`, () => {
        const b = box();
        const out = resizeBox(b, `e`, { x: 0.8, y: 0.5 }, SQUARE);
        expect(near(out.x, 0.4)).toBe(true);
        expect(near(out.y, 0.4)).toBe(true);
        expect(near(out.h, 0.2)).toBe(true);
        expect(near(out.w, 0.4)).toBe(true); // right edge now at 0.8
    });

    it(`clamps to a minimum extent instead of flipping`, () => {
        const b = box();
        const out = resizeBox(b, `e`, { x: 0.1, y: 0.5 }, SQUARE); // dragged past left edge
        expect(out.w).toBeGreaterThan(0);
        expect(near(out.x, 0.4)).toBe(true);
    });

    it(`keeps the OPPOSITE edge world-fixed under rotation`, () => {
        const b = box({ rotation: 35 });
        const wBefore = worldHandlePoint(b, `w`, SQUARE); // west side handle, world
        const out = resizeBox(b, `e`, { x: 0.85, y: 0.62 }, SQUARE);
        const wAfter = worldHandlePoint(out, `w`, SQUARE);
        // Dragging the EAST handle must not move the WEST edge in world space.
        expect(ptNear(wAfter, wBefore, 1e-9)).toBe(true);
    });

    it(`keeps the opposite CORNER world-fixed under rotation`, () => {
        const b = box({ rotation: -22 });
        const nwBefore = worldHandlePoint(b, `nw`, WIDE);
        const out = resizeBox(b, `se`, { x: 0.72, y: 0.78 }, WIDE);
        const nwAfter = worldHandlePoint(out, `nw`, WIDE);
        expect(ptNear(nwAfter, nwBefore, 1e-9)).toBe(true);
    });
});

describe(`rotateBox`, () => {
    it(`accumulates the pointer delta onto the original rotation`, () => {
        const b = box({ rotation: 10 });
        const piv = boxPivot(b);
        const start = angleAround({ x: 0.7, y: 0.5 }, piv, SQUARE); // 0°
        const now = angleAround({ x: 0.5, y: 0.7 }, piv, SQUARE); // +90° (CW)
        const out = rotateBox(b, start, now, 10, false);
        expect(near(out.rotation, 100, 1e-6)).toBe(true);
    });

    it(`snaps to 15° increments when asked`, () => {
        const b = box();
        const out = rotateBox(b, 0, 37, 0, true);
        expect(out.rotation).toBe(30);
    });

    it(`normalises into (−180, 180]`, () => {
        const out = rotateBox(box(), 0, 270, 0, false);
        expect(out.rotation).toBe(-90);
    });
});

describe(`movePivot`, () => {
    it(`keeps the box visually fixed (world corners unchanged)`, () => {
        const b = box({ rotation: 40 });
        const before = worldCorners(b, WIDE);
        const out = movePivot(b, { x: 0.42, y: 0.39 }, WIDE);
        const after = worldCorners(out, WIDE);
        for (let i = 0; i < 4; i++) expect(ptNear(after[i], before[i], 1e-9)).toBe(true);
        expect(ptNear(boxPivot(out), { x: 0.42, y: 0.39 })).toBe(true);
    });
});

describe(`moveBox`, () => {
    it(`translates the rect and a custom pivot together`, () => {
        const b = box({ pivot: { x: 0.45, y: 0.45 }, rotation: 12 });
        const out = moveBox(b, 0.1, -0.05);
        expect(ptNear({ x: out.x, y: out.y }, { x: 0.5, y: 0.35 })).toBe(true);
        expect(ptNear(out.pivot as Pt, { x: 0.55, y: 0.4 })).toBe(true);
        expect(out.rotation).toBe(12);
    });
});

describe(`handleCursor`, () => {
    it(`picks diagonal/orthogonal cursors for an un-rotated box`, () => {
        const b = box();
        expect(handleCursor(b, `e`, SQUARE)).toBe(`ew-resize`);
        expect(handleCursor(b, `n`, SQUARE)).toBe(`ns-resize`);
        expect(handleCursor(b, `se`, SQUARE)).toBe(`nwse-resize`);
        expect(handleCursor(b, `ne`, SQUARE)).toBe(`nesw-resize`);
        expect(handleCursor(b, `body`, SQUARE)).toBe(`move`);
    });

    it(`rotates the cursor with the box (a 90° turn swaps ew↔ns)`, () => {
        const b = box({ rotation: 90 });
        expect(handleCursor(b, `e`, SQUARE)).toBe(`ns-resize`);
        expect(handleCursor(b, `n`, SQUARE)).toBe(`ew-resize`);
    });

    it(`returns the rotate-symbol cursor for the rotate band`, () => {
        expect(handleCursor(box(), `rotate`, SQUARE)).toContain(`svg`);
    });
});

