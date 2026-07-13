/**
 * Oriented-box transform geometry (#118) — a small, dependency-free toolkit for
 * a Photoshop-style "free transform" box: corner + side resize, rotation about a
 * movable pivot, and screen-aware cursors. It is deliberately decoupled from the
 * censor editor (no React, no API types) so it can be reused for any draggable
 * rectangle (e.g. the crop frame, #110).
 *
 * ## Coordinate model
 * All box/point coordinates are NORMALISED to [0, 1] of the image. Rotation,
 * however, must be aspect-correct, so every function that rotates takes a `dims`
 * (the pixel dimensions of the space the box lives in — image pixels for the
 * canvas render, the displayed overlay size for hit-testing). Internally we map
 * normalised → pixels, rotate, map back, so a square looks square regardless of
 * the image's aspect ratio.
 *
 * Rotation uses the SCREEN convention (y grows downward, positive degrees =
 * clockwise) so it matches a CSS `transform: rotate()` exactly, keeping the DOM
 * overlay and the `<canvas>` render pixel-identical to the Rust publish render.
 */

export interface Pt {
    x: number;
    y: number;
}

/** Pixel dimensions of the coordinate space (used to make rotation aspect-correct). */
export interface Dims {
    w: number;
    h: number;
}

/**
 * An oriented box in normalised image coordinates. `x`/`y`/`w`/`h` describe the
 * AXIS-ALIGNED rectangle; the whole thing is then rotated clockwise by
 * `rotation` degrees about `pivot` (or its own centre when `pivot` is null).
 */
export interface OrientedBox {
    x: number;
    y: number;
    w: number;
    h: number;
    /** Clockwise rotation in degrees. */
    rotation: number;
    /** Custom pivot in normalised coords; null/undefined ⇒ box centre. */
    pivot?: Pt | null;
}

export type HandleId =
    | `nw`
    | `ne`
    | `se`
    | `sw`
    | `n`
    | `e`
    | `s`
    | `w`
    | `rotate`
    | `body`
    | `pivot`;

export const CORNER_IDS: HandleId[] = [`nw`, `ne`, `se`, `sw`];
export const SIDE_IDS: HandleId[] = [`n`, `e`, `s`, `w`];

/** Smallest allowed box extent (normalised) — prevents zero/negative sizing. */
const MIN_EXTENT = 0.005;

const DEG = Math.PI / 180;

// ─── Core points ────────────────────────────────────────────────────────────

/** Centre of the (un-rotated) rectangle, normalised. */
export const boxCenter = (b: OrientedBox): Pt => {
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** Effective pivot: the custom pivot if set, else the box centre. */
export const boxPivot = (b: OrientedBox): Pt => {
    return b.pivot ?? boxCenter(b);
}

/**
 * Rotate normalised point `p` around normalised `pivot` by `deg` degrees
 * clockwise, doing the maths in the pixel space defined by `dims`.
 */
export const rotateAround = (p: Pt, pivot: Pt, deg: number, dims: Dims): Pt => {
    const t = deg * DEG;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    // To pixel deltas (aspect-correct).
    const dx = (p.x - pivot.x) * dims.w;
    const dy = (p.y - pivot.y) * dims.h;
    // Clockwise rotation in screen (y-down) space — matches CSS rotate().
    const rx = dx * cos - dy * sin;
    const ry = dx * sin + dy * cos;
    return { x: pivot.x + rx / dims.w, y: pivot.y + ry / dims.h };
}

/** Local (un-rotated) anchor point of a handle, normalised. */
export const localHandlePoint = (b: OrientedBox, id: HandleId): Pt => {
    const { x, y, w, h } = b;
    switch (id) {
        case `nw`:
            return { x, y };
        case `ne`:
            return { x: x + w, y };
        case `se`:
            return { x: x + w, y: y + h };
        case `sw`:
            return { x, y: y + h };
        case `n`:
            return { x: x + w / 2, y };
        case `e`:
            return { x: x + w, y: y + h / 2 };
        case `s`:
            return { x: x + w / 2, y: y + h };
        case `w`:
            return { x, y: y + h / 2 };
        case `pivot`:
            return boxPivot(b);
        default:
            return boxCenter(b);
    }
}

/** World (rotated) position of a handle, normalised — for rendering + hit-test. */
export const worldHandlePoint = (b: OrientedBox, id: HandleId, dims: Dims): Pt => {
    return rotateAround(localHandlePoint(b, id), boxPivot(b), b.rotation, dims);
}

/** All rotated corner positions, normalised (for drawing the outline if needed). */
export const worldCorners = (b: OrientedBox, dims: Dims): Pt[] => {
    return CORNER_IDS.map((id) => worldHandlePoint(b, id, dims));
}

// ─── Hit-testing ────────────────────────────────────────────────────────────

export interface HitOptions {
    /** Handle hit radius in pixels. */
    handleTolPx: number;
    /** Width of the rotate band just outside the box, in pixels. */
    rotateMarginPx: number;
    /** Whether the pivot handle is grabbable (default true). */
    pivotGrabbable?: boolean;
    /** Pivot hit radius in pixels — defaults to a tighter `handleTolPx` so a
     *  body-move near the (centred) pivot still wins outside a small target. */
    pivotTolPx?: number;
}

/**
 * Classify a pointer (normalised) against the box: which handle / zone is under
 * it. Returns null when the pointer is outside even the rotate band (caller may
 * then start a fresh draw). Precedence: corner → side → pivot → body → rotate.
 */
export const hitTest = (b: OrientedBox, p: Pt, dims: Dims, opts: HitOptions): HandleId | null => {
    const pivot = boxPivot(b);
    // Inverse-rotate the pointer into the box's own (axis-aligned) frame.
    const pl = rotateAround(p, pivot, -b.rotation, dims);
    const tolX = opts.handleTolPx / dims.w;
    const tolY = opts.handleTolPx / dims.h;
    const near = (q: Pt) => Math.abs(pl.x - q.x) <= tolX && Math.abs(pl.y - q.y) <= tolY;

    // Corners (most specific) then sides.
    for (const id of CORNER_IDS) if (near(localHandlePoint(b, id))) return id;
    for (const id of SIDE_IDS) if (near(localHandlePoint(b, id))) return id;

    // Pivot — a small, dedicated target so dragging the box body still wins
    // everywhere except right on the pivot ring.
    const pivTolX = (opts.pivotTolPx ?? opts.handleTolPx) / dims.w;
    const pivTolY = (opts.pivotTolPx ?? opts.handleTolPx) / dims.h;
    const pv = localHandlePoint(b, `pivot`);
    if (
        opts.pivotGrabbable !== false &&
        Math.abs(pl.x - pv.x) <= pivTolX &&
        Math.abs(pl.y - pv.y) <= pivTolY
    ) {
        return `pivot`;
    }

    // Inside the rectangle → body (move).
    const inside =
        pl.x >= b.x && pl.x <= b.x + b.w && pl.y >= b.y && pl.y <= b.y + b.h;
    if (inside) return `body`;

    // Just outside → rotate band.
    const mX = opts.rotateMarginPx / dims.w;
    const mY = opts.rotateMarginPx / dims.h;
    const inBand =
        pl.x >= b.x - mX &&
        pl.x <= b.x + b.w + mX &&
        pl.y >= b.y - mY &&
        pl.y <= b.y + b.h + mY;
    return inBand ? `rotate` : null;
}

// ─── Resize ─────────────────────────────────────────────────────────────────

/**
 * Per-handle resize spec: the OPPOSITE handle that stays fixed in world space
 * while dragging, plus the expected sign of the extent change along the box's own
 * (u, v) axes. `0` means that axis is not driven by the pointer (its extent is
 * held at the original size — a true side resize).
 */
const RESIZE_SPEC: Record<string, { anchor: HandleId; su: number; sv: number }> = {
    se: { anchor: `nw`, su: 1, sv: 1 },
    sw: { anchor: `ne`, su: -1, sv: 1 },
    ne: { anchor: `sw`, su: 1, sv: -1 },
    nw: { anchor: `se`, su: -1, sv: -1 },
    e: { anchor: `w`, su: 1, sv: 0 },
    w: { anchor: `e`, su: -1, sv: 0 },
    s: { anchor: `n`, su: 0, sv: 1 },
    n: { anchor: `s`, su: 0, sv: -1 },
};

const dot = (ax: number, ay: number, bx: number, by: number) => ax * bx + ay * by;

/** Clamp a signed extent so it never flips past the anchor and respects a min. */
const clampSigned = (value: number, sign: number, minMag: number): number => {
    if (sign > 0) return Math.max(value, minMag);
    return Math.min(value, -minMag);
}

/** Derive an {x,y,w,h} (normalised) box from 4 world corners, preserving the
 *  pivot rule: a custom pivot stays world-fixed; a centre pivot stays the centre. */
const boxFromWorldCorners = (b: OrientedBox, cornersPx: Pt[], dims: Dims): OrientedBox => {
    const cornersNorm = cornersPx.map((c) => ({ x: c.x / dims.w, y: c.y / dims.h }));
    const keepPivot: Pt = b.pivot ?? {
        x: cornersNorm.reduce((s, c) => s + c.x, 0) / cornersNorm.length,
        y: cornersNorm.reduce((s, c) => s + c.y, 0) / cornersNorm.length,
    };
    const local = cornersNorm.map((c) => rotateAround(c, keepPivot, -b.rotation, dims));
    const xs = local.map((p) => p.x);
    const ys = local.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return {
        ...b,
        x,
        y,
        w: Math.max(...xs) - x,
        h: Math.max(...ys) - y,
        pivot: b.pivot ? { ...b.pivot } : null,
    };
}

/**
 * Resize the box by dragging handle `id` to `pointer` (normalised). The OPPOSITE
 * handle stays fixed in world space (Photoshop semantics) regardless of where the
 * pivot is; rotation is preserved. Dragging past the anchor clamps to a minimum
 * extent instead of flipping the rectangle.
 */
export const resizeBox = (b: OrientedBox, id: HandleId, pointer: Pt, dims: Dims): OrientedBox => {
    const spec = RESIZE_SPEC[id];
    if (!spec) return b;

    const t = b.rotation * DEG;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    const ux = cos;
    const uy = sin; // local +x in screen pixels
    const vx = -sin;
    const vy = cos; // local +y in screen pixels

    const pivot = boxPivot(b);
    const anchorN = rotateAround(localHandlePoint(b, spec.anchor), pivot, b.rotation, dims);
    const Ax = anchorN.x * dims.w;
    const Ay = anchorN.y * dims.h;
    const Px = pointer.x * dims.w;
    const Py = pointer.y * dims.h;
    const dx = Px - Ax;
    const dy = Py - Ay;

    const minU = MIN_EXTENT * dims.w;
    const minV = MIN_EXTENT * dims.h;

    let corners: Pt[];
    if (spec.su !== 0 && spec.sv !== 0) {
        // Corner drag — both extents driven by the pointer.
        const su = clampSigned(dot(dx, dy, ux, uy), spec.su, minU);
        const sv = clampSigned(dot(dx, dy, vx, vy), spec.sv, minV);
        corners = [
            { x: Ax, y: Ay },
            { x: Ax + su * ux, y: Ay + su * uy },
            { x: Ax + su * ux + sv * vx, y: Ay + su * uy + sv * vy },
            { x: Ax + sv * vx, y: Ay + sv * vy },
        ];
    } else if (spec.su !== 0) {
        // East/west side — width driven, height held; anchor is the opposite mid.
        const su = clampSigned(dot(dx, dy, ux, uy), spec.su, minU);
        const hp = (b.h * dims.h) / 2; // half-height in pixels along v
        corners = [
            { x: Ax - hp * vx, y: Ay - hp * vy },
            { x: Ax + hp * vx, y: Ay + hp * vy },
            { x: Ax + su * ux + hp * vx, y: Ay + su * uy + hp * vy },
            { x: Ax + su * ux - hp * vx, y: Ay + su * uy - hp * vy },
        ];
    } else {
        // North/south side — height driven, width held.
        const sv = clampSigned(dot(dx, dy, vx, vy), spec.sv, minV);
        const wp = (b.w * dims.w) / 2; // half-width in pixels along u
        corners = [
            { x: Ax - wp * ux, y: Ay - wp * uy },
            { x: Ax + wp * ux, y: Ay + wp * uy },
            { x: Ax + sv * vx + wp * ux, y: Ay + sv * vy + wp * uy },
            { x: Ax + sv * vx - wp * ux, y: Ay + sv * vy - wp * uy },
        ];
    }

    return boxFromWorldCorners(b, corners, dims);
}

// ─── Rotation ───────────────────────────────────────────────────────────────

/** Angle (degrees, screen/clockwise) of point `p` around `pivot`. */
export const angleAround = (p: Pt, pivot: Pt, dims: Dims): number => {
    const dx = (p.x - pivot.x) * dims.w;
    const dy = (p.y - pivot.y) * dims.h;
    return Math.atan2(dy, dx) / DEG;
}

/**
 * Rotate the box so the pointer that started at `startAngle` (degrees, from
 * {@link angleAround}) and is now at `currentAngle` rotates it from
 * `origRotation`. Pass `snap` to lock to 15° increments (Shift in Photoshop).
 */
export const rotateBox = (
    b: OrientedBox,
    startAngle: number,
    currentAngle: number,
    origRotation: number,
    snap = false,
): OrientedBox => {
    let rot = origRotation + (currentAngle - startAngle);
    if (snap) rot = Math.round(rot / 15) * 15;
    // Normalise to (−180, 180] for tidy display.
    rot = ((((rot + 180) % 360) + 360) % 360) - 180;
    return { ...b, rotation: rot };
}

// ─── Move box / move pivot ──────────────────────────────────────────────────

/** Translate the whole box (and its custom pivot) by a normalised delta. */
export const moveBox = (b: OrientedBox, dx: number, dy: number): OrientedBox => {
    return {
        ...b,
        x: b.x + dx,
        y: b.y + dy,
        pivot: b.pivot ? { x: b.pivot.x + dx, y: b.pivot.y + dy } : b.pivot,
    };
}

/**
 * Move ONLY the pivot to `newPivot` (normalised) while keeping the box visually
 * fixed — exactly Photoshop's behaviour. We recompute the un-rotated rectangle so
 * that rotating it about the new pivot reproduces the same world-space corners.
 */
export const movePivot = (b: OrientedBox, newPivot: Pt, dims: Dims): OrientedBox => {
    const world = worldCorners(b, dims);
    const local = world.map((c) => rotateAround(c, newPivot, -b.rotation, dims));
    const xs = local.map((p) => p.x);
    const ys = local.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return {
        ...b,
        x,
        y,
        w: Math.max(...xs) - x,
        h: Math.max(...ys) - y,
        pivot: { ...newPivot },
    };
}

// ─── Cursors ────────────────────────────────────────────────────────────────

/** Outward direction (local, un-rotated) for each resize handle. */
const OUTWARD: Record<string, Pt> = {
    nw: { x: -1, y: -1 },
    n: { x: 0, y: -1 },
    ne: { x: 1, y: -1 },
    e: { x: 1, y: 0 },
    se: { x: 1, y: 1 },
    s: { x: 0, y: 1 },
    sw: { x: -1, y: 1 },
    w: { x: -1, y: 0 },
};

const RESIZE_CURSORS = [`ew-resize`, `nwse-resize`, `ns-resize`, `nesw-resize`];

/**
 * The rotate affordance cursor — a Photoshop-style CURVED DOUBLE-ARROW (an arc with
 * an arrowhead at each end). CSS has no native "rotate" cursor keyword, so a data-URI
 * is unavoidable. White stroke over a black halo so it stays legible on any
 * background; hotspot at the centre (14, 14).
 */
export const ROTATE_CURSOR =
    `url("data:image/svg+xml;utf8,` +
    encodeURIComponent(
        `<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28' fill='none' stroke-linecap='round' stroke-linejoin='round'>` +
            // black halo (drawn first, wider) then the white glyph on top.
            `<g stroke='black' stroke-width='4'>` +
                `<path d='M6 18 A9 9 0 1 1 22 18'/>` +   // ~270° arc, open at the bottom
                `<path d='M3 14 L6 18 L10 16'/>` +        // left arrowhead (tangent, points down-out)
                `<path d='M25 14 L22 18 L18 16'/>` +      // right arrowhead (tangent, points down-out)
            `</g>` +
            `<g stroke='white' stroke-width='2'>` +
                `<path d='M6 18 A9 9 0 1 1 22 18'/>` +
                `<path d='M3 14 L6 18 L10 16'/>` +
                `<path d='M25 14 L22 18 L18 16'/>` +
            `</g>` +
        `</svg>`,
    ) +
    `") 14 14, auto`;

/**
 * CSS cursor for a handle, accounting for the box's rotation so a corner cursor
 * still points "diagonally" relative to the rotated box (Photoshop snaps to the
 * nearest of the 8 directional resize cursors).
 */
export const handleCursor = (b: OrientedBox, id: HandleId, dims: Dims): string => {
    if (id === `body` || id === `pivot`) return `move`;
    if (id === `rotate`) return ROTATE_CURSOR;
    const dir = OUTWARD[id];
    if (!dir) return `default`;
    // Rotate the outward direction into screen space (pixel-aspect aware).
    const t = b.rotation * DEG;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    const sx = (dir.x * dims.w) * cos - (dir.y * dims.h) * sin;
    const sy = (dir.x * dims.w) * sin + (dir.y * dims.h) * cos;
    let ang = Math.atan2(sy, sx) / DEG; // screen angle of the outward arrow
    ang = ((ang % 180) + 180) % 180; // resize cursors are symmetric → [0,180)
    const bucket = Math.round(ang / 45) % 4; // 0:ew 1:nwse 2:ns 3:nesw
    return RESIZE_CURSORS[bucket];
}
