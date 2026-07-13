import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import type { UndoableAction } from "@/lib/mowsContext/ActionManager";
import { MowsContext } from "@/lib/mowsContext/MowsContext";

import FloorplanEditor from "./FloorplanEditor";
import { DEFAULT_FLOORPLAN_EDITOR_STRINGS } from "./strings";
import type { DoorElement, FloorplanDocument, WallElement } from "./types";

const wall: WallElement = {
    id: `w1`,
    kind: `wall`,
    points: [
        [2, 2],
        [12, 2]
    ],
    closed: false,
    thickness: 0.24,
    height: 2.7,
    baseHeight: 0,
    zOrder: 0
};

const door: DoorElement = {
    id: `d1`,
    kind: `door`,
    wall: { wallId: `w1`, segment: 0, offset: 3 },
    width: 0.9,
    height: 2.1,
    hinge: `start`,
    swingSide: `left`,
    zOrder: 0
};

const makeDocument = (): FloorplanDocument => ({
    schemaVersion: 1,
    levels: [
        { id: `l1`, name: `EG`, ordinal: 0, elevation: 0, background: null, elements: [wall, door] }
    ]
});

const Harness = ({ contextValue }: { contextValue?: unknown }) => {
    const [doc, setDoc] = useState(makeDocument);
    const editor = <FloorplanEditor value={doc} onChange={(next) => setDoc(next)} />;
    if (contextValue === undefined) return editor;
    return (
        <MowsContext.Provider value={contextValue as React.ContextType<typeof MowsContext>}>
            {editor}
        </MowsContext.Provider>
    );
};

const rowNames = () =>
    [...screen.queryAllByTestId(`fp-element-row`)].map((r) =>
        (r.textContent ?? ``).replace(/löschen|Delete/gi, ``).trim()
    );

describe(`undo bridge — fallback mode (no MowsProvider)`, () => {
    it(`deleting via the panel is undoable with Ctrl+Z and redoable with Ctrl+Shift+Z`, async () => {
        render(<Harness />);
        expect(screen.getAllByTestId(`fp-element-row`)).toHaveLength(2);
        expect(screen.getByTestId(`fp-undo`)).toBeDisabled();

        // Delete the wall — cascades the door, one undo step.
        await userEvent.click(screen.getAllByTestId(`fp-element-delete`)[0]);
        expect(screen.queryAllByTestId(`fp-element-row`)).toHaveLength(0);
        expect(screen.getByTestId(`fp-undo`)).toBeEnabled();

        const container = screen.getByTestId(`floorplan-editor`);
        fireEvent.keyDown(container, { key: `z`, ctrlKey: true });
        expect(screen.getAllByTestId(`fp-element-row`)).toHaveLength(2);
        expect(rowNames()).toEqual([`Wall 1`, `Door 1`]);
        expect(screen.getByTestId(`fp-redo`)).toBeEnabled();

        fireEvent.keyDown(container, { key: `z`, ctrlKey: true, shiftKey: true });
        expect(screen.queryAllByTestId(`fp-element-row`)).toHaveLength(0);
    });

    it(`the TopBar undo/redo buttons drive the fallback stack`, async () => {
        render(<Harness />);
        await userEvent.click(screen.getAllByTestId(`fp-element-delete`)[1]); // door only
        expect(screen.getAllByTestId(`fp-element-row`)).toHaveLength(1);

        await userEvent.click(screen.getByTestId(`fp-undo`));
        expect(screen.getAllByTestId(`fp-element-row`)).toHaveLength(2);

        await userEvent.click(screen.getByTestId(`fp-redo`));
        expect(screen.getAllByTestId(`fp-element-row`)).toHaveLength(1);
    });

    it(`Delete key removes the current selection with cascade`, async () => {
        render(<Harness />);
        const wallStroke = document.querySelector(
            `[data-fp-kind="wall"] polyline`
        ) as SVGPolylineElement;
        fireEvent.pointerDown(wallStroke, { button: 0, pointerId: 5, clientX: 10, clientY: 10 });
        fireEvent.pointerUp(wallStroke, { pointerId: 5 });

        fireEvent.keyDown(screen.getByTestId(`floorplan-editor`), { key: `Delete` });
        // Wall + anchored door both gone.
        expect(screen.queryAllByTestId(`fp-element-row`)).toHaveLength(0);
    });
});

describe(`undo bridge — managed mode (ActionManager present)`, () => {
    interface FakeAction {
        id: string;
        handlers: Map<string, unknown>;
    }

    const makeFakeManager = () => {
        const actions = new Map<string, FakeAction>();
        const handlers = new Map<
            string,
            {
                executeAction(e?: unknown, s?: unknown, p?: unknown): UndoableAction | void;
                invertAction(p: unknown): void;
                payloadByteBudget?: number;
            }
        >();
        const undoStack: UndoableAction[] = [];
        const redoStack: UndoableAction[] = [];
        const subscribers = new Set<() => void>();
        const notify = () => subscribers.forEach((s) => s());
        const dispatched: unknown[] = [];
        return {
            dispatched,
            getAction: (id: string) => actions.get(id),
            defineAction: (action: { id: string }) =>
                actions.set(action.id, { id: action.id, handlers: new Map() }),
            registerActionHandler: (actionId: string, handler: never) =>
                handlers.set(actionId, handler),
            unregisterActionHandler: (actionId: string) => handlers.delete(actionId),
            dispatchAction: (actionId: string, _e?: unknown, _s?: unknown, payload?: unknown) => {
                dispatched.push(payload);
                const result = handlers.get(actionId)?.executeAction(undefined, null, payload);
                if (result) {
                    undoStack.push(result);
                    redoStack.length = 0;
                    notify();
                }
            },
            undo: async () => {
                const entry = undoStack.pop();
                if (!entry) return;
                handlers.get(entry.actionId)?.invertAction(entry.inversePayload);
                redoStack.push(entry);
                notify();
            },
            redo: async () => {
                const entry = redoStack.pop();
                if (!entry) return;
                handlers.get(entry.actionId)?.executeAction(undefined, null, entry.forwardPayload);
                undoStack.push(entry);
                notify();
            },
            getUndoStack: () => undoStack,
            getRedoStack: () => redoStack,
            subscribe: (listener: () => void) => {
                subscribers.add(listener);
                return () => subscribers.delete(listener);
            }
        };
    };

    const makeContext = (actionManager: unknown) => ({
        actionManager,
        t: { floorplanEditor: DEFAULT_FLOORPLAN_EDITOR_STRINGS, actions: {} }
    });

    it(`commits through dispatchAction and undoes via the manager's stack`, async () => {
        const manager = makeFakeManager();
        render(<Harness contextValue={makeContext(manager)} />);

        await userEvent.click(screen.getAllByTestId(`fp-element-delete`)[0]);
        expect(screen.queryAllByTestId(`fp-element-row`)).toHaveLength(0);

        // The dispatch carried the command payload and produced an undoable
        // entry with a localized label descriptor.
        expect(manager.dispatched).toHaveLength(1);
        const entry = manager.getUndoStack()[0];
        expect(entry.describe.labelKey).toBe(`floorplanEditor.cmd.removeElements`);
        expect(entry.inversePayload).toHaveProperty(`command.type`, `add-elements`);

        // TopBar undo goes through the manager (global stack semantics).
        await userEvent.click(screen.getByTestId(`fp-undo`));
        expect(screen.getAllByTestId(`fp-element-row`)).toHaveLength(2);

        await userEvent.click(screen.getByTestId(`fp-redo`));
        expect(screen.queryAllByTestId(`fp-element-row`)).toHaveLength(0);
    });

    it(`registers exactly one hidden dispatch-only action per editorId`, () => {
        const manager = makeFakeManager();
        render(<Harness contextValue={makeContext(manager)} />);
        expect(manager.getAction(`mows.floorplanEditor.edit:floorplan`)).toBeDefined();
    });
});
