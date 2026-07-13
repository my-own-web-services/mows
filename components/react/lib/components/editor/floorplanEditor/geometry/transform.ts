/** Pure viewport maths: client px ↔ world metres, cursor-invariant zoom and
 *  workspace clamping. Deliberately built on `getBoundingClientRect` numbers
 *  (never `getScreenCTM`) so it runs unchanged under jsdom in tests. */

import type { Vec2 } from "../types";

/** The visible world window in metres; maps 1:1 to the SVG `viewBox`. */
export interface Viewport {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface ClientRect {
    left: number;
    top: number;
    width: number;
    height: number;
}

export const clientPointToWorld = (
    rect: ClientRect,
    viewport: Viewport,
    clientX: number,
    clientY: number
): Vec2 => {
    if (rect.width <= 0 || rect.height <= 0) return [viewport.x, viewport.y];
    return [
        viewport.x + ((clientX - rect.left) / rect.width) * viewport.w,
        viewport.y + ((clientY - rect.top) / rect.height) * viewport.h
    ];
};

export const worldToClient = (rect: ClientRect, viewport: Viewport, point: Vec2): Vec2 => {
    if (viewport.w <= 0 || viewport.h <= 0) return [rect.left, rect.top];
    return [
        rect.left + ((point[0] - viewport.x) / viewport.w) * rect.width,
        rect.top + ((point[1] - viewport.y) / viewport.h) * rect.height
    ];
};

/** Screen px → world metres for hit radii and handle sizes. */
export const pxToWorld = (px: number, pxPerMetre: number): number =>
    pxPerMetre > 0 ? px / pxPerMetre : 0;

/**
 * Zoom by `factor` (>1 zooms out) keeping the world point under the cursor
 * stationary. The width is clamped to `[minSpan, maxSpan]`; height follows the
 * viewport's aspect ratio.
 */
export const zoomAtPoint = (
    viewport: Viewport,
    worldPoint: Vec2,
    factor: number,
    limits: { minSpan: number; maxSpan: number }
): Viewport => {
    const w = Math.min(Math.max(viewport.w * factor, limits.minSpan), limits.maxSpan);
    const f = w / viewport.w;
    return {
        x: worldPoint[0] - (worldPoint[0] - viewport.x) * f,
        y: worldPoint[1] - (worldPoint[1] - viewport.y) * f,
        w,
        h: viewport.h * f
    };
};

export interface WorkspaceBounds {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

/**
 * Free navigation with a safety net: the viewport CENTRE must stay inside the
 * workspace, so the plan can be pushed half off-screen but never lost. Span is
 * untouched (zoom limits own that).
 */
export const clampViewport = (viewport: Viewport, workspace: WorkspaceBounds): Viewport => {
    const cx = Math.min(Math.max(viewport.x + viewport.w / 2, workspace.minX), workspace.maxX);
    const cy = Math.min(Math.max(viewport.y + viewport.h / 2, workspace.minY), workspace.maxY);
    return { ...viewport, x: cx - viewport.w / 2, y: cy - viewport.h / 2 };
};

/** Viewport that shows `bounds` with a relative margin, at the given aspect. */
export const fitViewport = (
    bounds: WorkspaceBounds,
    aspectHOverW: number,
    options: { marginFraction?: number; minSpan?: number } = {}
): Viewport => {
    const margin = options.marginFraction ?? 0.1;
    const minSpan = options.minSpan ?? 1;
    const spanX = Math.max(bounds.maxX - bounds.minX, minSpan);
    const spanY = Math.max(bounds.maxY - bounds.minY, minSpan);
    const w = Math.max(spanX, spanY / aspectHOverW) * (1 + margin * 2);
    const h = w * aspectHOverW;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    return { x: cx - w / 2, y: cy - h / 2, w, h };
};
