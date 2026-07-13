/** Viewport state + navigation for the stage: wheel-zoom at the cursor (via a
 *  NON-passive native listener — React's `onWheel` is passive and cannot
 *  preventDefault page scroll), pan gestures, workspace clamping and
 *  fit-to-content. All maths delegates to the pure `geometry/transform`
 *  module, and screen↔world mapping uses `getBoundingClientRect` only, so the
 *  hook is fully exercisable under jsdom by stubbing the rect. */

import { useCallback, useMemo, useRef, useState } from "react";

import type { Vec2 } from "./types";
import {
    clampViewport,
    clientPointToWorld,
    fitViewport,
    zoomAtPoint,
    type Viewport,
    type WorkspaceBounds
} from "./geometry/transform";
import { WORKSPACE, ZOOM_MAX_SPAN, ZOOM_MIN_SPAN } from "./constants";

const ZOOM_LIMITS = { minSpan: ZOOM_MIN_SPAN, maxSpan: ZOOM_MAX_SPAN };
/** Height/width before the first ResizeObserver measurement arrives. */
const DEFAULT_ASPECT = 0.6;

export interface UseViewportResult {
    viewport: Viewport;
    /** Current scale; drives screen-constant handle sizes and hit radii. */
    pxPerMetre: number;
    /** Screen client coordinates → world metres (rect-based, jsdom-safe). */
    clientToWorld(clientX: number, clientY: number): Vec2;
    /** Attach to the stage <svg>: measures the rect + owns the wheel listener. */
    stageRef(node: SVGSVGElement | null): void;
    svgNode(): SVGSVGElement | null;
    zoomBy(factor: number): void;
    panBy(dxClientPx: number, dyClientPx: number, viewportAtStart?: Viewport): void;
    fitTo(bounds: WorkspaceBounds): void;
}

export const useViewport = (initial?: Viewport): UseViewportResult => {
    const [viewport, setViewport] = useState<Viewport>(
        initial ?? fitViewport(WORKSPACE, DEFAULT_ASPECT, { marginFraction: 0.02 })
    );
    const viewportRef = useRef(viewport);
    viewportRef.current = viewport;

    const nodeRef = useRef<SVGSVGElement | null>(null);
    const wheelCleanupRef = useRef<(() => void) | null>(null);
    const resizeObserverRef = useRef<ResizeObserver | null>(null);

    const measure = useCallback((): {
        left: number;
        top: number;
        width: number;
        height: number;
    } => {
        const node = nodeRef.current;
        if (!node) return { left: 0, top: 0, width: 0, height: 0 };
        const rect = node.getBoundingClientRect();
        return {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height
        };
    }, []);

    const clientToWorld = useCallback(
        (clientX: number, clientY: number): Vec2 =>
            clientPointToWorld(measure(), viewportRef.current, clientX, clientY),
        [measure]
    );

    const applyAspect = useCallback(() => {
        const rect = measure();
        if (rect.width <= 0 || rect.height <= 0) return;
        const aspect = rect.height / rect.width;
        setViewport((v) => {
            const h = v.w * aspect;
            if (Math.abs(h - v.h) < 1e-9) return v;
            // Keep the centre-y anchored while the aspect settles.
            return clampViewport({ ...v, y: v.y + (v.h - h) / 2, h }, WORKSPACE);
        });
    }, [measure]);

    const stageRef = useCallback(
        (node: SVGSVGElement | null) => {
            wheelCleanupRef.current?.();
            wheelCleanupRef.current = null;
            resizeObserverRef.current?.disconnect();
            resizeObserverRef.current = null;
            nodeRef.current = node;
            if (!node) return;

            const onWheel = (e: WheelEvent) => {
                e.preventDefault();
                const at = clientPointToWorld(measure(), viewportRef.current, e.clientX, e.clientY);
                const factor = e.deltaY > 0 ? 1.1 : 1 / 1.1;
                setViewport((v) =>
                    clampViewport(zoomAtPoint(v, at, factor, ZOOM_LIMITS), WORKSPACE)
                );
            };
            node.addEventListener(`wheel`, onWheel, { passive: false });
            wheelCleanupRef.current = () => node.removeEventListener(`wheel`, onWheel);

            if (typeof ResizeObserver !== `undefined`) {
                const observer = new ResizeObserver(applyAspect);
                observer.observe(node);
                resizeObserverRef.current = observer;
            }
            applyAspect();
        },
        [applyAspect, measure]
    );

    const zoomBy = useCallback((factor: number) => {
        setViewport((v) =>
            clampViewport(
                zoomAtPoint(v, [v.x + v.w / 2, v.y + v.h / 2], factor, ZOOM_LIMITS),
                WORKSPACE
            )
        );
    }, []);

    const panBy = useCallback(
        (dxClientPx: number, dyClientPx: number, viewportAtStart?: Viewport) => {
            const rect = measure();
            if (rect.width <= 0 || rect.height <= 0) return;
            const base = viewportAtStart ?? viewportRef.current;
            // Delta against the gesture-start viewport avoids drift accumulation.
            // Per-axis factors: identical once the aspect has synced, but exact
            // even while viewBox and element aspect briefly disagree (resize).
            const perPxX = base.w / rect.width;
            const perPxY = base.h / rect.height;
            setViewport(
                clampViewport(
                    {
                        ...base,
                        x: base.x - dxClientPx * perPxX,
                        y: base.y - dyClientPx * perPxY
                    },
                    WORKSPACE
                )
            );
        },
        [measure]
    );

    const fitTo = useCallback(
        (bounds: WorkspaceBounds) => {
            const rect = measure();
            const aspect =
                rect.width > 0 && rect.height > 0 ? rect.height / rect.width : DEFAULT_ASPECT;
            setViewport(clampViewport(fitViewport(bounds, aspect, { minSpan: 4 }), WORKSPACE));
        },
        [measure]
    );

    const pxPerMetre = useMemo(() => {
        const rect = measure();
        return rect.width > 0 ? rect.width / viewport.w : 800 / viewport.w;
    }, [viewport, measure]);

    return {
        viewport,
        pxPerMetre,
        clientToWorld,
        stageRef,
        svgNode: () => nodeRef.current,
        zoomBy,
        panBy,
        fitTo
    };
};
