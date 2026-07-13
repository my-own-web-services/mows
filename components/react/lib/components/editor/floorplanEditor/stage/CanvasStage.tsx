/** The editing surface: one <svg> whose viewBox IS the viewport (metres).
 *  Purely presentational — every gesture decision lives in the parent; this
 *  component renders layers, forwards pointer events and exposes the cursor
 *  as a `data-cursor` attribute (assertable in tests, styled via CSS). */

import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";

import type { Viewport, WorkspaceBounds } from "../geometry/transform";
import { GridLayer } from "./GridLayer";

export type StageCursor = `default` | `grab` | `grabbing` | `crosshair` | `move`;

const CURSOR_CLASS: Record<StageCursor, string> = {
    default: `cursor-default`,
    grab: `cursor-grab`,
    grabbing: `cursor-grabbing`,
    crosshair: `cursor-crosshair`,
    move: `cursor-move`
};

export const CanvasStage = ({
    stageRef,
    viewport,
    workspace,
    pxPerMetre,
    gridStep,
    cursor,
    ariaLabel,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onClick,
    onDoubleClick,
    children
}: {
    stageRef(node: SVGSVGElement | null): void;
    viewport: Viewport;
    workspace: WorkspaceBounds;
    pxPerMetre: number;
    gridStep: number;
    cursor: StageCursor;
    ariaLabel: string;
    onPointerDown?(e: ReactPointerEvent<SVGSVGElement>): void;
    onPointerMove?(e: ReactPointerEvent<SVGSVGElement>): void;
    onPointerUp?(e: ReactPointerEvent<SVGSVGElement>): void;
    onPointerCancel?(e: ReactPointerEvent<SVGSVGElement>): void;
    onClick?(e: React.MouseEvent<SVGSVGElement>): void;
    onDoubleClick?(e: React.MouseEvent<SVGSVGElement>): void;
    children?: ReactNode;
}) => {
    return (
        <svg
            ref={stageRef}
            data-testid={`floorplan-stage`}
            data-cursor={cursor}
            role={`application`}
            aria-label={ariaLabel}
            viewBox={`${viewport.x} ${viewport.y} ${viewport.w} ${viewport.h}`}
            className={`bg-background block h-full w-full touch-none select-none ${CURSOR_CLASS[cursor]}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onClick={onClick}
            onDoubleClick={onDoubleClick}
        >
            <GridLayer
                viewport={viewport}
                workspace={workspace}
                pxPerMetre={pxPerMetre}
                minorStep={gridStep}
                majorStep={1}
            />
            {children}
        </svg>
    );
};
