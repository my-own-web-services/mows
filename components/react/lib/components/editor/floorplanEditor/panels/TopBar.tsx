/** Bar above the canvas: zoom cluster (out / current span / in / fit) and
 *  undo/redo. The zoom readout shows the visible width in metres — more
 *  meaningful in a metric plan editor than an arbitrary percentage. */

import { Maximize, Minus, Plus, Redo2, Undo2 } from "lucide-react";

import { Button } from "@/components/ui/button";

import type { FloorplanEditorStrings } from "../strings";

export const TopBar = ({
    strings,
    viewportWidthM,
    canUndo,
    canRedo,
    onZoomIn,
    onZoomOut,
    onFit,
    onUndo,
    onRedo
}: {
    strings: FloorplanEditorStrings;
    viewportWidthM: number;
    canUndo: boolean;
    canRedo: boolean;
    onZoomIn(): void;
    onZoomOut(): void;
    onFit(): void;
    onUndo(): void;
    onRedo(): void;
}) => {
    return (
        <div className={`border-border bg-card flex h-10 items-center gap-1 border-b px-1.5`}>
            <Button
                type={`button`}
                size={`icon`}
                variant={`ghost`}
                className={`size-7`}
                aria-label={strings.topBar.zoomOut}
                data-testid={`fp-zoom-out`}
                onClick={onZoomOut}
            >
                <Minus className={`size-4`} aria-hidden={`true`} />
            </Button>
            <span
                className={`text-muted-foreground w-14 text-center text-xs tabular-nums`}
                data-testid={`fp-zoom-readout`}
            >
                {Math.round(viewportWidthM)} m
            </span>
            <Button
                type={`button`}
                size={`icon`}
                variant={`ghost`}
                className={`size-7`}
                aria-label={strings.topBar.zoomIn}
                data-testid={`fp-zoom-in`}
                onClick={onZoomIn}
            >
                <Plus className={`size-4`} aria-hidden={`true`} />
            </Button>
            <Button
                type={`button`}
                size={`icon`}
                variant={`ghost`}
                className={`size-7`}
                aria-label={strings.topBar.fit}
                data-testid={`fp-zoom-fit`}
                onClick={onFit}
            >
                <Maximize className={`size-4`} aria-hidden={`true`} />
            </Button>
            <span className={`bg-border mx-1 h-5 w-px`} aria-hidden={`true`} />
            <Button
                type={`button`}
                size={`icon`}
                variant={`ghost`}
                className={`size-7`}
                aria-label={strings.topBar.undo}
                data-testid={`fp-undo`}
                disabled={!canUndo}
                onClick={onUndo}
            >
                <Undo2 className={`size-4`} aria-hidden={`true`} />
            </Button>
            <Button
                type={`button`}
                size={`icon`}
                variant={`ghost`}
                className={`size-7`}
                aria-label={strings.topBar.redo}
                data-testid={`fp-redo`}
                disabled={!canRedo}
                onClick={onRedo}
            >
                <Redo2 className={`size-4`} aria-hidden={`true`} />
            </Button>
        </div>
    );
};
