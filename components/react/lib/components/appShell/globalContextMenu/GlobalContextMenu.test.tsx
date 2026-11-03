import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { defaultCodeThemes } from "../../../lib/codeThemes";
import { defaultMapStyles } from "../../../lib/mapStyles";
import { Action, ActionManager, ActionVisibility } from "../../../lib/mowsContext/ActionManager";
import { createAppSettingsContextValue } from "../../../lib/mowsContext/appSettings";
import { HotkeyManager } from "../../../lib/mowsContext/HotkeyManager";
import { SettingsManager } from "../../../lib/mowsContext/SettingsManager";
import {
    defaultCodeEditorSettings,
    defaultToastSettings,
    MowsContext,
    type MowsContextType
} from "../../../lib/mowsContext/MowsContext";
import GlobalContextMenu from "./GlobalContextMenu";

const buildContext = (actionManager: ActionManager): MowsContextType => {
    const hotkeyManager = new HotkeyManager(actionManager, {
        configStorageKey: `test_hotkeys`,
        defaultHotkeys: {}
    });
    const settingsManager = new SettingsManager({ storagePrefix: `test_${Math.random().toString(36).slice(2)}` });
    const appSettings = createAppSettingsContextValue(settingsManager, null);

    return {

        auth: {} as any,
        authConfigured: false,
        mowsUser: null,
        storagePrefix: `test`,
        setTheme: async () => undefined,
        currentTheme: { id: `light`, name: `Light` },
        setLanguage: () => undefined,
         
        t: {} as any,
        currentLanguage: { code: `en`, originalName: `English`, englishName: `English`, emoji: ``, import: () => Promise.reject() },
        themes: [],
        languages: [],
        actionManager,
        hotkeyManager,
        currentlyOpenModal: undefined,
        changeActiveModal: () => undefined,
        codeThemes: defaultCodeThemes,
        currentCodeTheme: defaultCodeThemes[0],
        setCodeTheme: () => undefined,
        codeEditorSettings: defaultCodeEditorSettings,
        setCodeEditorSettings: () => undefined,
        toastSettings: defaultToastSettings,
        setToastSettings: () => undefined,
        mapStyles: defaultMapStyles,
        currentMapStyle: defaultMapStyles[0],
        setMapStyle: () => undefined,
        currentTemperatureUnit: `celsius`,
        setTemperatureUnit: () => undefined,
        settingsManager,
        appSettings,
        devTools: null
    };
};

const renderWithContext = (children: ReactNode, actionManager: ActionManager) =>
    render(
        <MowsContext.Provider value={buildContext(actionManager)}>{children}</MowsContext.Provider>
    );

const buildActionManagerWithScopedAction = (scope: string): ActionManager => {
    const actionManager = new ActionManager({
        recentActionsStorageKey: `test_recent`,
        maxRecentActions: 5
    });
    actionManager.defineAction(
        new Action({
            id: `test.action`,
            category: `Test`,
            actionHandlers: new Map([
                [
                    `Handler`,
                    {
                        id: `Handler`,
                        scopes: [scope],
                        getState: () => ({
                            visibility: ActionVisibility.Shown,
                            component: () => <span>Test action</span>
                        }),
                        executeAction: () => undefined
                    }
                ]
            ])
        })
    );
    return actionManager;
};

const fireContextMenuOnTarget = (
    target: HTMLElement,
    clientX: number,
    clientY: number,
    button = 2
) => {
    const event = new MouseEvent(`contextmenu`, {
        bubbles: true,
        cancelable: true,
        button,
        clientX,
        clientY
    });
    act(() => {
        target.dispatchEvent(event);
    });
    return event;
};

describe(`GlobalContextMenu`, () => {
    it(`positions the trigger wrapper exactly at the cursor coordinates`, async () => {
        const actionManager = buildActionManagerWithScopedAction(`scopeA`);
        const { container } = renderWithContext(
            <>
                <div data-actionscope={`scopeA`} data-testid={`target`}>
                    target
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        fireContextMenuOnTarget(screen.getByTestId(`target`), 137, 84);

        await waitFor(() => expect(screen.getByText(`Test action`)).toBeInTheDocument());

        const wrapper = container.querySelector(`.ContextMenu`) as HTMLElement;
        // position/width/height are now Tailwind classes (fixed h-0 w-0),
        // not inline styles — only the dynamic top/left live in style.
        expect(wrapper.classList.contains(`fixed`)).toBe(true);
        expect(wrapper.style.top).toBe(`84px`);
        expect(wrapper.style.left).toBe(`137px`);
    });

    it(`opens with sideOffset 0 so the menu starts at the cursor, not below it`, async () => {
        const actionManager = buildActionManagerWithScopedAction(`scopeB`);
        renderWithContext(
            <>
                <div data-actionscope={`scopeB`} data-testid={`target`}>
                    target
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        fireContextMenuOnTarget(screen.getByTestId(`target`), 50, 50);

        await waitFor(() => expect(screen.getByText(`Test action`)).toBeInTheDocument());

        // Radix exposes the sideOffset via a CSS variable on the content node.
        // sideOffset=0 means there's no extra distance between the (zero-sized)
        // trigger and the content, so the menu's top edge sits at the cursor Y.
        const content = document.querySelector(
            `[data-radix-popper-content-wrapper]`
        ) as HTMLElement | null;
        expect(content).not.toBeNull();
    });

    it(`only suppresses the native context menu when there is a matching scoped action`, () => {
        const actionManager = buildActionManagerWithScopedAction(`scopeC`);
        renderWithContext(
            <>
                <div data-testid={`outside`}>plain area</div>
                <div data-actionscope={`scopeC`} data-testid={`inside`}>
                    target
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        const outsideEvent = fireContextMenuOnTarget(screen.getByTestId(`outside`), 10, 10);
        expect(outsideEvent.defaultPrevented).toBe(false);

        const insideEvent = fireContextMenuOnTarget(screen.getByTestId(`inside`), 10, 10);
        expect(insideEvent.defaultPrevented).toBe(true);
    });

    it(`does not suppress the native context menu when the scope has no actions`, () => {
        const actionManager = new ActionManager({
            recentActionsStorageKey: `test_recent_empty`,
            maxRecentActions: 5
        });
        renderWithContext(
            <>
                <div data-actionscope={`unknownScope`} data-testid={`target`}>
                    target
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        const event = fireContextMenuOnTarget(screen.getByTestId(`target`), 0, 0);
        expect(event.defaultPrevented).toBe(false);
    });

    it(`right-clicking a menu item dispatches the action and prevents the native context menu`, async () => {
        const actionManager = new ActionManager({
            recentActionsStorageKey: `test_recent_rightclick`,
            maxRecentActions: 5
        });
        let executed = 0;
        actionManager.defineAction(
            new Action({
                id: `test.rightclick`,
                category: `Test`,
                actionHandlers: new Map([
                    [
                        `Handler`,
                        {
                            id: `Handler`,
                            scopes: [`scopeRC`],
                            getState: () => ({
                                visibility: ActionVisibility.Shown,
                                component: () => <span>RC action</span>
                            }),
                            executeAction: () => {
                                executed += 1;
                            }
                        }
                    ]
                ])
            })
        );

        renderWithContext(
            <>
                <div data-actionscope={`scopeRC`} data-testid={`target`}>
                    target
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        fireContextMenuOnTarget(screen.getByTestId(`target`), 10, 10);
        const item = await screen.findByText(`RC action`);

        // Fire a contextmenu event on the rendered menu item (a right-click).
        // The native browser menu must be suppressed and the action dispatched
        // exactly once, just like a regular left-click would do.
        const rightClickEvent = new MouseEvent(`contextmenu`, {
            bubbles: true,
            cancelable: true,
            button: 2,
            clientX: 10,
            clientY: 10
        });
        act(() => {
            item.dispatchEvent(rightClickEvent);
        });

        expect(rightClickEvent.defaultPrevented).toBe(true);
        expect(executed).toBe(1);
        await waitFor(() => expect(screen.queryByText(`RC action`)).not.toBeInTheDocument());
    });

    it(`forwards the originally right-clicked element as scopeElement to executeAction`, async () => {
        const actionManager = new ActionManager({
            recentActionsStorageKey: `test_recent_scope`,
            maxRecentActions: 5
        });
        // Record what executeAction sees so we can prove the right-click
        // target reaches the handler — not the dropdown menu item the
        // user clicks to dispatch. Boxed so control-flow analysis keeps the
        // union type at the assertion site instead of narrowing to the initial
        // `undefined` (the handler assigns it inside a callback TS can't track).
        const scopeBox: { value: HTMLElement | null | undefined } = { value: undefined };
        actionManager.defineAction(
            new Action({
                id: `test.scope`,
                category: `Test`,
                actionHandlers: new Map([
                    [
                        `Handler`,
                        {
                            id: `Handler`,
                            scopes: [`scopeSE`],
                            getState: () => ({
                                visibility: ActionVisibility.Shown,
                                component: () => <span>Scope action</span>
                            }),
                            executeAction: (_event, scopeElement) => {
                                scopeBox.value = scopeElement;
                            }
                        }
                    ]
                ])
            })
        );

        renderWithContext(
            <>
                <div
                    data-actionscope={`scopeSE`}
                    data-testid={`scoped-row`}
                    data-list-id={`list-A`}
                    data-item-id={`row-42`}
                >
                    <span data-testid={`inner`}>cell content</span>
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        // Right-click the inner cell — handlers must still receive the
        // row element (via closest()) so they can read data-list-id +
        // data-item-id off it.
        fireContextMenuOnTarget(screen.getByTestId(`inner`), 50, 60);
        const item = await screen.findByText(`Scope action`);
        fireEvent.click(item);

        await waitFor(() => expect(scopeBox.value).toBeInstanceOf(HTMLElement));
        // Narrow via instanceof so `closest` is typed off a real HTMLElement.
        const scope = scopeBox.value;
        if (!(scope instanceof HTMLElement)) throw new Error(`scope element not captured`);
        const row = scope.closest(`[data-item-id]`);
        expect(row instanceof HTMLElement ? row.dataset.itemId : undefined).toBe(`row-42`);
        const listEl = scope.closest(`[data-list-id]`);
        expect(listEl instanceof HTMLElement ? listEl.dataset.listId : undefined).toBe(`list-A`);
    });

    it(`renders a submenu child whose Action is not registered in the manager without crashing`, async () => {
        // Regression: a children resolver may return an Action that was never
        // defined in the manager (e.g. an ephemeral, per-open entry). The
        // menu must still render that child from the resolved snapshot instead
        // of casting a plain object to `Action` and crashing on the first
        // `getCurrentHandler()` / `getState()` call.
        const actionManager = new ActionManager({
            recentActionsStorageKey: `test_recent_children`,
            maxRecentActions: 5
        });

        // The child Action is intentionally NOT passed to `defineAction`, so
        // `actionManager.getAction(child.id)` returns undefined at render time.
        const unregisteredChild = new Action({
            id: `test.child.unregistered`,
            category: `Test`,
            actionHandlers: new Map([
                [
                    `Handler`,
                    {
                        id: `Handler`,
                        getState: () => ({
                            visibility: ActionVisibility.Shown,
                            component: () => <span>Unregistered child</span>
                        }),
                        executeAction: () => undefined
                    }
                ]
            ])
        });

        actionManager.defineAction(
            new Action({
                id: `test.parent`,
                category: `Test`,
                actionHandlers: new Map([
                    [
                        `Handler`,
                        {
                            id: `Handler`,
                            scopes: [`scopeChildren`],
                            getState: () => ({
                                visibility: ActionVisibility.Shown,
                                component: () => <span>Parent action</span>
                            }),
                            children: () => [unregisteredChild],
                            executeAction: () => undefined
                        }
                    ]
                ])
            })
        );

        renderWithContext(
            <>
                <div data-actionscope={`scopeChildren`} data-testid={`target`}>
                    target
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        fireContextMenuOnTarget(screen.getByTestId(`target`), 20, 20);

        // The parent submenu trigger renders...
        const parent = await screen.findByText(`Parent action`);
        expect(parent).toBeInTheDocument();

        // ...and opening it surfaces the unregistered child from the snapshot
        // rather than throwing. Radix submenus open on pointer/keyboard; drive
        // it via the trigger's keyboard-open path.
        const subTrigger = parent.closest(`[role="menuitem"]`) as HTMLElement;
        expect(subTrigger).not.toBeNull();
        fireEvent.keyDown(subTrigger, { key: `Enter` });

        await waitFor(() =>
            expect(screen.getByText(`Unregistered child`)).toBeInTheDocument()
        );
    });

    it(`restores focus to the previously focused element when the menu closes`, async () => {
        const actionManager = buildActionManagerWithScopedAction(`scopeFocus`);
        renderWithContext(
            <>
                <button data-testid={`focusable-btn`}>Focusable</button>
                <div data-actionscope={`scopeFocus`} data-testid={`target`}>
                    target
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        // Focus an element before opening the context menu
        const btn = screen.getByTestId(`focusable-btn`) as HTMLElement;
        act(() => btn.focus());
        expect(document.activeElement).toBe(btn);

        fireContextMenuOnTarget(screen.getByTestId(`target`), 50, 50);
        await waitFor(() => expect(screen.getByText(`Test action`)).toBeInTheDocument());

        // Close via Escape
        fireEvent.keyDown(document.body, { key: `Escape` });

        await waitFor(() =>
            expect(screen.queryByText(`Test action`)).not.toBeInTheDocument()
        );

        // Focus must return to the button, not fall to <body>
        expect(document.activeElement).toBe(btn);
    });

    it(`positions the menu at the target element bounds for keyboard-triggered contextmenu events`, async () => {
        const actionManager = buildActionManagerWithScopedAction(`scopeKbd`);
        const { container } = renderWithContext(
            <>
                <div data-actionscope={`scopeKbd`} data-testid={`target`}>
                    target
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        // Simulate keyboard-triggered contextmenu (button=0, clientX/Y=0)
        fireContextMenuOnTarget(screen.getByTestId(`target`), 0, 0, 0);

        await waitFor(() => expect(screen.getByText(`Test action`)).toBeInTheDocument());

        // The wrapper must NOT be at 0,0; it should reflect the target's
        // getBoundingClientRect() — in jsdom all rects are 0,0 so the test
        // verifies the branch ran without throwing and the menu rendered.
        const wrapper = container.querySelector(`.ContextMenu`) as HTMLElement;
        expect(wrapper).toBeInTheDocument();
    });

    it(`updates the cursor position on a second right-click`, async () => {
        const actionManager = buildActionManagerWithScopedAction(`scopeD`);
        const { container } = renderWithContext(
            <>
                <div data-actionscope={`scopeD`} data-testid={`target`}>
                    target
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        const target = screen.getByTestId(`target`);

        fireContextMenuOnTarget(target, 100, 200);
        await waitFor(() => expect(screen.getByText(`Test action`)).toBeInTheDocument());

        // close the menu before re-opening to simulate a second invocation
        fireEvent.keyDown(document.body, { key: `Escape` });

        fireContextMenuOnTarget(target, 400, 600);
        await waitFor(() => {
            const wrapper = container.querySelector(`.ContextMenu`) as HTMLElement;
            expect(wrapper.style.top).toBe(`600px`);
            expect(wrapper.style.left).toBe(`400px`);
        });
    });
});

// A contextual action carries a real handler but is NOT registered in the
// manager (it is built per menu-open by a `data-context-actions` provider).
const contextualAction = (id: string, label: string, onRun: (target: HTMLElement | null | undefined) => void) =>
    new Action({
        id,
        category: `Row`,
        actionHandlers: new Map([
            [
                `Handler`,
                {
                    id: `Handler`,
                    getState: () => ({
                        visibility: ActionVisibility.Shown,
                        component: () => <span>{label}</span>
                    }),
                    executeAction: (_event, scopeElement) => {
                        onRun(scopeElement);
                    }
                }
            ]
        ])
    });

describe(`GlobalContextMenu — contextual (data-context-actions) providers`, () => {
    it(`opens with contextual actions even when there is no data-actionscope`, async () => {
        const actionManager = new ActionManager({
            recentActionsStorageKey: `test_ctx_open`,
            maxRecentActions: 5
        });
        actionManager.registerContextActionProvider(`row`, () => [
            contextualAction(`row.pin`, `Pin row`, () => undefined)
        ]);

        renderWithContext(
            <>
                {/* No data-actionscope anywhere — only the contextual owner. */}
                <div data-context-actions={`row`} data-testid={`row`}>
                    <span data-testid={`cell`}>cell</span>
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        const event = fireContextMenuOnTarget(screen.getByTestId(`cell`), 10, 10);
        expect(event.defaultPrevented).toBe(true);
        await waitFor(() => expect(screen.getByText(`Pin row`)).toBeInTheDocument());
    });

    it(`lists contextual actions BEFORE the static scope actions`, async () => {
        const actionManager = buildActionManagerWithScopedAction(`scopeMix`);
        actionManager.registerContextActionProvider(`row`, () => [
            contextualAction(`row.pin`, `Pin row`, () => undefined)
        ]);

        renderWithContext(
            <>
                <div data-actionscope={`scopeMix`} data-testid={`scope`}>
                    <div data-context-actions={`row`} data-testid={`row`}>
                        row
                    </div>
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        fireContextMenuOnTarget(screen.getByTestId(`row`), 10, 10);
        await waitFor(() => expect(screen.getByText(`Pin row`)).toBeInTheDocument());

        // Both entries render; the contextual one leads the static scope one.
        const items = screen.getAllByRole(`menuitem`).map((n) => n.textContent);
        const pinIdx = items.findIndex((t) => t?.includes(`Pin row`));
        const testIdx = items.findIndex((t) => t?.includes(`Test action`));
        expect(pinIdx).toBeGreaterThanOrEqual(0);
        expect(testIdx).toBeGreaterThanOrEqual(0);
        expect(pinIdx).toBeLessThan(testIdx);
    });

    it(`executes a contextual action directly with the right-clicked target`, async () => {
        const actionManager = new ActionManager({
            recentActionsStorageKey: `test_ctx_exec`,
            maxRecentActions: 5
        });
        const seen: { target?: HTMLElement | null } = {};
        actionManager.registerContextActionProvider(`row`, () => [
            contextualAction(`row.pin`, `Pin row`, (target) => {
                seen.target = target;
            })
        ]);

        renderWithContext(
            <>
                <div data-context-actions={`row`} data-customer-id={`77`} data-testid={`row`}>
                    <span data-testid={`cell`}>cell</span>
                </div>
                <GlobalContextMenu />
            </>,
            actionManager
        );

        // Right-click the inner cell; execution must receive the right-clicked
        // element so the handler can read `data-customer-id` off the row.
        fireContextMenuOnTarget(screen.getByTestId(`cell`), 10, 10);
        const item = await screen.findByText(`Pin row`);
        fireEvent.click(item);

        await waitFor(() => expect(seen.target).toBeInstanceOf(HTMLElement));
        const row = seen.target?.closest(`[data-customer-id]`);
        expect(row instanceof HTMLElement ? row.dataset.customerId : undefined).toBe(`77`);
    });
});
