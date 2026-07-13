/** Undo integration. With a MowsProvider present, every committed command is
 *  dispatched through the global ActionManager: it lands on the ONE undo
 *  stack (correctly interleaved with other app actions), Ctrl+Z/Ctrl+Shift+Z
 *  work through the existing core hotkeys, and entries show localized labels
 *  in the history panel. Commands are small JSON (the manager persists undo
 *  payloads to sessionStorage under a byte budget — the reason the editor
 *  uses a command pattern instead of document snapshots).
 *
 *  Without a provider the hook falls back to an internal command stack and
 *  the editor's container-local Ctrl+Z handling. */

import { useCallback, useContext, useEffect, useRef, useState } from "react";

import {
    Action,
    ActionVisibility,
    type ActionHandler,
    type UndoableAction
} from "@/lib/mowsContext/ActionManager";
import { MowsContext } from "@/lib/mowsContext/MowsContext";

import { applyCommand, describeCommand, invertCommand, type FloorplanCommand } from "./commands";
import { FALLBACK_UNDO_DEPTH, UNDO_PAYLOAD_BYTE_BUDGET } from "./constants";
import type { FloorplanChange, FloorplanDocument } from "./types";

const changeForCommand = (command: FloorplanCommand): FloorplanChange => {
    switch (command.type) {
        case `add-elements`:
            return {
                type: `element-add`,
                levelId: command.levelId,
                elementIds: command.elements.map((e) => e.id)
            };
        case `remove-elements`:
            return {
                type: `element-remove`,
                levelId: command.levelId,
                elementIds: command.elements.map((e) => e.id)
            };
        case `move-elements`:
            return { type: `element-update`, levelId: command.levelId, elementIds: command.ids };
        case `move-vertex`:
            return {
                type: `element-update`,
                levelId: command.levelId,
                elementIds: [command.id, ...command.openings.map((o) => o.id)]
            };
        case `move-opening`:
        case `update-properties`:
            return { type: `element-update`, levelId: command.levelId, elementIds: [command.id] };
        case `add-level`:
            return { type: `level-add`, levelId: command.level.id };
        case `remove-level`:
            return { type: `level-remove`, levelId: command.level.id };
        case `set-background`:
            return { type: `background`, levelId: command.levelId };
    }
};

export interface UndoBridge {
    /** Apply a command as ONE undoable step. */
    commit(command: FloorplanCommand): void;
    undo(): void;
    redo(): void;
    canUndo: boolean;
    canRedo: boolean;
    /** True when undo runs through the mows ActionManager (global stack). */
    managed: boolean;
}

export const useUndoBridge = ({
    editorId,
    docRef,
    apply,
    undoTargetMissing
}: {
    editorId: string;
    /** Always holds the LATEST document (controlled-component safe). */
    docRef: React.RefObject<FloorplanDocument>;
    apply(next: FloorplanDocument, change: FloorplanChange): void;
    /** Localized error for undo entries whose targets no longer exist. */
    undoTargetMissing: string;
}): UndoBridge => {
    const context = useContext(MowsContext);
    const actionManager = context?.actionManager;
    const actionId = `mows.floorplanEditor.edit:${editorId}`;

    // Refs so the registered handler always sees fresh callbacks/strings.
    const applyRef = useRef(apply);
    applyRef.current = apply;
    const missingRef = useRef(undoTargetMissing);
    missingRef.current = undoTargetMissing;

    const run = useCallback(
        (command: FloorplanCommand) => {
            const next = applyCommand(docRef.current as FloorplanDocument, command);
            applyRef.current(next, changeForCommand(command));
        },
        [docRef]
    );

    // ----- managed mode (MowsProvider present) -----------------------------
    useEffect(() => {
        if (!actionManager) return;
        if (!actionManager.getAction(actionId)) {
            actionManager.defineAction(
                new Action({
                    id: actionId,
                    category: `FloorplanEditor`,
                    // Dispatch-only: the palette should never list raw edit
                    // commands, and usage tracking would be pure noise.
                    hideInCommandPalette: true,
                    doNotTrackUsage: true
                })
            );
        }
        const handler: ActionHandler = {
            id: `FloorplanEditor:${editorId}`,
            scopes: [`floorplanEditor`],
            payloadByteBudget: UNDO_PAYLOAD_BYTE_BUDGET,
            getState: () => ({ visibility: ActionVisibility.Hidden }),
            executeAction: (_event, _scope, payload): UndoableAction | void => {
                const command = (payload as { command?: FloorplanCommand } | undefined)?.command;
                if (!command) return;
                run(command);
                return {
                    id: ``,
                    actionId,
                    forwardPayload: { command },
                    inversePayload: { command: invertCommand(command) },
                    timestamp: Date.now(),
                    describe: describeCommand(command)
                };
            },
            invertAction: (inversePayload) => {
                const command = (inversePayload as { command?: FloorplanCommand } | undefined)
                    ?.command;
                if (!command) throw new Error(missingRef.current);
                try {
                    run(command);
                } catch {
                    // Referenced ids are gone (document replaced externally).
                    throw new Error(missingRef.current);
                }
            }
        };
        actionManager.registerActionHandler(actionId, handler);
        return () => actionManager.unregisterActionHandler(actionId, handler.id);
    }, [actionManager, actionId, editorId, run]);

    // Global stack sizes drive the toolbar button states.
    const [stackSizes, setStackSizes] = useState<[number, number]>([0, 0]);
    useEffect(() => {
        if (!actionManager) return;
        const update = () =>
            setStackSizes([
                actionManager.getUndoStack().length,
                actionManager.getRedoStack().length
            ]);
        update();
        return actionManager.subscribe(update);
    }, [actionManager]);

    // ----- fallback mode (no provider) --------------------------------------
    const fallbackRef = useRef<{ undo: FloorplanCommand[]; redo: FloorplanCommand[] }>({
        undo: [],
        redo: []
    });
    const [fallbackSizes, setFallbackSizes] = useState<[number, number]>([0, 0]);
    const syncFallback = () =>
        setFallbackSizes([fallbackRef.current.undo.length, fallbackRef.current.redo.length]);

    const commit = useCallback(
        (command: FloorplanCommand) => {
            if (actionManager) {
                actionManager.dispatchAction(actionId, undefined, null, { command });
                return;
            }
            run(command);
            const stack = fallbackRef.current;
            stack.undo.push(command);
            if (stack.undo.length > FALLBACK_UNDO_DEPTH) stack.undo.shift();
            stack.redo = [];
            syncFallback();
        },
        [actionManager, actionId, run]
    );

    const undo = useCallback(() => {
        if (actionManager) {
            void actionManager.undo();
            return;
        }
        const stack = fallbackRef.current;
        const command = stack.undo.pop();
        if (!command) return;
        run(invertCommand(command));
        stack.redo.push(command);
        syncFallback();
    }, [actionManager, run]);

    const redo = useCallback(() => {
        if (actionManager) {
            void actionManager.redo();
            return;
        }
        const stack = fallbackRef.current;
        const command = stack.redo.pop();
        if (!command) return;
        run(command);
        stack.undo.push(command);
        syncFallback();
    }, [actionManager, run]);

    const [canUndo, canRedo] = actionManager ? stackSizes : fallbackSizes;
    return {
        commit,
        undo,
        redo,
        canUndo: canUndo > 0,
        canRedo: canRedo > 0,
        managed: !!actionManager
    };
};
