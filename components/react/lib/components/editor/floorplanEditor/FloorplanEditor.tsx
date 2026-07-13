/** FloorplanEditor — a floor-plan editing surface (walls, wall-bound door and
 *  window openings, zones, stairs, fixtures, a calibratable trace image,
 *  multiple storeys) as a controlled component: the host owns the document,
 *  the editor renders `value` and reports every mutation via `onChange`.
 *
 *  Navigation is Photoshop-like: wheel zooms at the cursor, the pan tool or a
 *  held Space bar (temporary hand) or the middle mouse button drag the view.
 *  The viewport is transient state and never enters the document or undo. */

import { Hand, MousePointer2 } from "lucide-react";
import {
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent
} from "react";

import { MowsContext } from "@/lib/mowsContext/MowsContext";
import { cn } from "@/lib/utils";

import { buildRemoveElements } from "./commands";
import { GRID_DEFAULT, WORKSPACE } from "./constants";
import type { FloorplanEditorProps, InteractionState, ToolId } from "./editorTypes";
import type { Vec2 } from "./types";
import { contentBounds } from "./geometry/contentBounds";
import { marqueeSelect, normalizeRect } from "./geometry/hitTest";
import { CanvasStage, type StageCursor } from "./stage/CanvasStage";
import { ElementsLayer } from "./stage/ElementsLayer";
import { HandlesLayer } from "./stage/HandlesLayer";
import { hitTargetFromEvent } from "./stage/hitTargetFromEvent";
import { MarqueeRect } from "./stage/MarqueeRect";
import { ElementsPanel } from "./panels/ElementsPanel";
import { Toolbar, type ToolbarTool } from "./panels/Toolbar";
import { TopBar } from "./panels/TopBar";
import { DEFAULT_FLOORPLAN_EDITOR_STRINGS } from "./strings";
import { useSpacePan } from "./useSpacePan";
import { useUndoBridge } from "./useUndoBridge";
import { useViewport } from "./useViewport";

export type { FloorplanEditorProps } from "./editorTypes";

const FloorplanEditor = ({
    value,
    onChange,
    levelId,
    onLevelChange: _onLevelChange,
    customElements = [],
    selectedIds,
    onSelectionChange,
    editorId = `floorplan`,
    readOnly = false,
    className
}: FloorplanEditorProps) => {
    const context = useContext(MowsContext);
    const strings = context?.t.floorplanEditor ?? DEFAULT_FLOORPLAN_EDITOR_STRINGS;

    const containerRef = useRef<HTMLDivElement | null>(null);
    const [activeTool, setActiveTool] = useState<ToolId>(`select`);
    const [interaction, setInteraction] = useState<InteractionState>({ mode: `idle` });
    const [hoveredId, setHoveredId] = useState<string | null>(null);
    const spaceHeld = useSpacePan(containerRef, !readOnly);
    const view = useViewport();

    // The active level: controlled via `levelId`, defaulting to the first.
    const level = value.levels.find((l) => l.id === levelId) ?? value.levels[0];
    const elements = useMemo(() => level?.elements ?? [], [level]);

    // The undo bridge reads the LATEST document through this ref, so handler
    // closures registered once stay correct across controlled re-renders.
    const docRef = useRef(value);
    docRef.current = value;
    const bridge = useUndoBridge({
        editorId,
        docRef,
        apply: onChange,
        undoTargetMissing: strings.undoTargetMissing
    });

    // Selection: controlled when `selectedIds` is provided, internal otherwise.
    const [internalSelection, setInternalSelection] = useState<string[]>([]);
    const selection = selectedIds ?? internalSelection;
    const setSelection = useCallback(
        (ids: string[]) => {
            if (!selectedIds) setInternalSelection(ids);
            onSelectionChange?.(ids);
        },
        [selectedIds, onSelectionChange]
    );
    const selectionSet = new Set(selection);

    // Prune the selection when selected elements leave the document.
    useEffect(() => {
        const existing = new Set(elements.map((e) => e.id));
        if (selection.some((id) => !existing.has(id))) {
            setSelection(selection.filter((id) => existing.has(id)));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- reacting to document changes only
    }, [elements]);

    const lockedIds = new Set(elements.filter((e) => e.locked).map((e) => e.id));

    const gestureRef = useRef<
        | {
              type: `pan`;
              pointerId: number;
              startClient: [number, number];
              viewportAtStart: typeof view.viewport;
          }
        | { type: `marquee`; pointerId: number; start: Vec2; additive: boolean }
        | null
    >(null);

    const beginPan = useCallback(
        (e: ReactPointerEvent<SVGSVGElement>, via: `tool` | `space` | `middle`) => {
            gestureRef.current = {
                type: `pan`,
                pointerId: e.pointerId,
                startClient: [e.clientX, e.clientY],
                viewportAtStart: view.viewport
            };
            view.svgNode()?.setPointerCapture?.(e.pointerId);
            setInteraction({
                mode: `panning`,
                via,
                startClient: [e.clientX, e.clientY],
                viewportAtStart: view.viewport
            });
        },
        [view]
    );

    const endGesture = useCallback(
        (e: ReactPointerEvent<SVGSVGElement>) => {
            const gesture = gestureRef.current;
            if (!gesture || gesture.pointerId !== e.pointerId) return;
            view.svgNode()?.releasePointerCapture?.(e.pointerId);
            gestureRef.current = null;
            if (gesture.type === `marquee` && interaction.mode === `marquee`) {
                const rect = normalizeRect(interaction.startWorld, interaction.currentWorld);
                const hits = marqueeSelect(rect, elements).filter((id) => !lockedIds.has(id));
                setSelection(gesture.additive ? [...new Set([...selection, ...hits])] : hits);
            }
            setInteraction({ mode: `idle` });
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- reads live gesture state
        [view, interaction, elements, selection, setSelection]
    );

    const onPointerDown = useCallback(
        (e: ReactPointerEvent<SVGSVGElement>) => {
            containerRef.current?.focus?.();
            if (gestureRef.current) return;
            // Middle button pans with ANY tool; Space or the pan tool pan on left.
            if (e.button === 1) return beginPan(e, `middle`);
            if (e.button === 0 && spaceHeld) return beginPan(e, `space`);
            if (e.button === 0 && activeTool === `pan`) return beginPan(e, `tool`);
            if (e.button !== 0 || readOnly || activeTool !== `select`) return;

            const hit = hitTargetFromEvent(e.target);
            if (hit.kind === `element` && !lockedIds.has(hit.id)) {
                if (e.shiftKey) {
                    setSelection(
                        selection.includes(hit.id)
                            ? selection.filter((id) => id !== hit.id)
                            : [...selection, hit.id]
                    );
                } else if (!selection.includes(hit.id)) {
                    setSelection([hit.id]);
                }
                return;
            }
            if (hit.kind === `empty`) {
                const start = view.clientToWorld(e.clientX, e.clientY);
                const additive = e.shiftKey;
                if (!additive) setSelection([]);
                gestureRef.current = { type: `marquee`, pointerId: e.pointerId, start, additive };
                view.svgNode()?.setPointerCapture?.(e.pointerId);
                setInteraction({
                    mode: `marquee`,
                    startWorld: start,
                    currentWorld: start,
                    additive
                });
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- reads live selection state
        [activeTool, beginPan, spaceHeld, readOnly, selection, setSelection, view]
    );

    const onPointerMove = useCallback(
        (e: ReactPointerEvent<SVGSVGElement>) => {
            const gesture = gestureRef.current;
            if (gesture?.type === `pan` && gesture.pointerId === e.pointerId) {
                view.panBy(
                    e.clientX - gesture.startClient[0],
                    e.clientY - gesture.startClient[1],
                    gesture.viewportAtStart
                );
                return;
            }
            if (gesture?.type === `marquee` && gesture.pointerId === e.pointerId) {
                const current = view.clientToWorld(e.clientX, e.clientY);
                setInteraction({
                    mode: `marquee`,
                    startWorld: gesture.start,
                    currentWorld: current,
                    additive: gesture.additive
                });
                return;
            }
            if (activeTool === `select`) {
                const hit = hitTargetFromEvent(e.target);
                setHoveredId(hit.kind === `element` && !lockedIds.has(hit.id) ? hit.id : null);
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- reads live gesture state
        [view, activeTool]
    );

    const deleteElements = useCallback(
        (ids: string[]) => {
            if (readOnly || !level) return;
            const command = buildRemoveElements(level, ids);
            if (command) bridge.commit(command);
        },
        [readOnly, level, bridge]
    );

    const isEditableTarget = (target: EventTarget | null): boolean =>
        target instanceof HTMLElement &&
        (target.tagName === `INPUT` ||
            target.tagName === `TEXTAREA` ||
            target.tagName === `SELECT` ||
            target.isContentEditable);

    // Container-local keys: Delete removes the selection; in fallback mode
    // (no MowsProvider) Ctrl+Z / Ctrl+Shift+Z run the internal stack — with a
    // provider the global core hotkeys own those combos.
    const onKeyDown = useCallback(
        (e: React.KeyboardEvent<HTMLDivElement>) => {
            if (isEditableTarget(e.target)) return;
            if ((e.key === `Delete` || e.key === `Backspace`) && selection.length > 0) {
                e.preventDefault();
                deleteElements(selection);
                return;
            }
            if (!bridge.managed && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === `z`) {
                e.preventDefault();
                if (e.shiftKey) bridge.redo();
                else bridge.undo();
            }
        },
        [selection, deleteElements, bridge]
    );

    const fitToContent = useCallback(() => {
        view.fitTo(contentBounds(elements, level?.background));
    }, [view, elements, level]);

    const cursor: StageCursor =
        interaction.mode === `panning`
            ? `grabbing`
            : spaceHeld || activeTool === `pan`
              ? `grab`
              : `default`;

    const tools: ToolbarTool[] = [
        { id: `select`, label: strings.tools.select, icon: MousePointer2, hotkey: `v` },
        { id: `pan`, label: strings.tools.pan, icon: Hand, hotkey: `h` }
    ];

    return (
        <div
            ref={containerRef}
            tabIndex={0}
            data-testid={`floorplan-editor`}
            data-actionscope={`floorplanEditor`}
            onKeyDown={onKeyDown}
            className={cn(
                `border-border bg-background focus-visible:ring-ring grid h-full min-h-0 grid-cols-[auto_minmax(0,1fr)_16rem] overflow-hidden rounded-md border focus-visible:ring-2 focus-visible:outline-none`,
                className
            )}
        >
            <Toolbar
                tools={tools}
                activeTool={activeTool}
                onSelect={setActiveTool}
                ariaLabel={strings.ariaLabel}
            />
            <div className={`flex min-h-0 min-w-0 flex-col`}>
                <TopBar
                    strings={strings}
                    viewportWidthM={view.viewport.w}
                    canUndo={bridge.canUndo}
                    canRedo={bridge.canRedo}
                    onZoomIn={() => view.zoomBy(1 / 1.25)}
                    onZoomOut={() => view.zoomBy(1.25)}
                    onFit={fitToContent}
                    onUndo={bridge.undo}
                    onRedo={bridge.redo}
                />
                <div className={`relative min-h-0 flex-1`}>
                    <CanvasStage
                        stageRef={view.stageRef}
                        viewport={view.viewport}
                        workspace={WORKSPACE}
                        pxPerMetre={view.pxPerMetre}
                        gridStep={GRID_DEFAULT}
                        cursor={cursor}
                        ariaLabel={strings.ariaLabel}
                        onPointerDown={onPointerDown}
                        onPointerMove={onPointerMove}
                        onPointerUp={endGesture}
                        onPointerCancel={endGesture}
                    >
                        <ElementsLayer
                            elements={elements}
                            selectedIds={selectionSet}
                            hoveredId={hoveredId}
                            pxPerMetre={view.pxPerMetre}
                            customDefinitions={customElements}
                            invalidOpeningTitle={strings.invalidOpening}
                        />
                        <HandlesLayer
                            elements={elements}
                            selectedIds={selectionSet}
                            pxPerMetre={view.pxPerMetre}
                            interactive={activeTool === `select`}
                        />
                        {interaction.mode === `marquee` && (
                            <MarqueeRect
                                start={interaction.startWorld}
                                current={interaction.currentWorld}
                                pxPerMetre={view.pxPerMetre}
                            />
                        )}
                    </CanvasStage>
                </div>
            </div>
            <div className={`border-border bg-card flex min-h-0 flex-col border-l`}>
                <ElementsPanel
                    elements={elements}
                    selectedIds={selectionSet}
                    hoveredId={hoveredId}
                    strings={strings}
                    customDefinitions={customElements}
                    onSelect={(id, additive) =>
                        setSelection(
                            additive
                                ? selection.includes(id)
                                    ? selection.filter((s) => s !== id)
                                    : [...selection, id]
                                : [id]
                        )
                    }
                    onHover={setHoveredId}
                    onDelete={(id) => deleteElements([id])}
                />
            </div>
        </div>
    );
};

export default FloorplanEditor;
