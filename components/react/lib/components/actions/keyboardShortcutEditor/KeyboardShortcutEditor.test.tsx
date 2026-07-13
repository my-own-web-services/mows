import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { defaultCodeThemes } from "../../../lib/codeThemes";
import baseEn from "../../../lib/languages/en-US/default";
import { Action, ActionManager, ActionVisibility } from "../../../lib/mowsContext/ActionManager";
import { HotkeyManager } from "../../../lib/mowsContext/HotkeyManager";
import {
    defaultCodeEditorSettings,
    defaultToastSettings,
    MowsContext,
    type MowsContextType
} from "../../../lib/mowsContext/MowsContext";
import KeyboardShortcutEditor from "./KeyboardShortcutEditor";

const setupContext = (registered: { id: string; combos?: string[] }[]): MowsContextType => {
    const am = new ActionManager({ recentActionsStorageKey: `t`, maxRecentActions: 5 });
    for (const r of registered) {
        am.defineAction(
            new Action({
                id: r.id,
                category: `test`,
                actionHandlers: new Map([
                    [
                        `h`,
                        {
                            id: `h`,
                            scopes: [`s`],
                            getState: () => ({ visibility: ActionVisibility.Shown }),
                            executeAction: () => undefined
                        }
                    ]
                ])
            })
        );
    }
    const defaultHotkeys: Record<string, { keyCombinations: string[] }> = {};
    for (const r of registered) if (r.combos) defaultHotkeys[r.id] = { keyCombinations: r.combos };
    const hm = new HotkeyManager(am, { configStorageKey: `t-hk`, defaultHotkeys });
    return {

        auth: {} as never,
        authConfigured: false,
        mowsUser: null,
        storagePrefix: `test`,
        setTheme: async () => undefined,
        currentTheme: { id: `light`, name: `Light` },
        setLanguage: () => undefined,
        t: baseEn,
        currentLanguage: undefined,
        themes: [],
        languages: [],
        actionManager: am,
        hotkeyManager: hm,
        currentlyOpenModal: undefined,
        changeActiveModal: () => undefined,
        codeThemes: defaultCodeThemes,
        currentCodeTheme: defaultCodeThemes[0],
        setCodeTheme: () => undefined,
        codeEditorSettings: defaultCodeEditorSettings,
        setCodeEditorSettings: () => undefined,
        toastSettings: defaultToastSettings,
        setToastSettings: () => undefined
    } as unknown as MowsContextType;
};

const renderEditor = (mowsContext: MowsContextType) =>
    render(
        <MowsContext.Provider value={mowsContext}>
            <KeyboardShortcutEditor />
        </MowsContext.Provider>
    );

describe(`KeyboardShortcutEditor`, () => {
    // The manager persists into localStorage (`t-hk`); clear it so each test
    // starts from its own default hotkeys instead of inheriting a prior test's.
    beforeEach(() => {
        localStorage.clear();
    });

    it(`lists every registered action`, () => {
        const mowsContext = setupContext([
            { id: `actionA`, combos: [`mod+a`] },
            { id: `actionB`, combos: [`mod+b`] }
        ]);
        renderEditor(mowsContext);
        expect(screen.getByText(`actionA`)).toBeInTheDocument();
        expect(screen.getByText(`actionB`)).toBeInTheDocument();
    });

    it(`renders the currently-bound key combos for each action`, () => {
        const mowsContext = setupContext([{ id: `act`, combos: [`mod+shift+p`] }]);
        const { container } = renderEditor(mowsContext);
        // KeyComboDisplay renders one <kbd> per segment — mod+shift+p has 3.
        const kbds = container.querySelectorAll(`kbd`);
        expect(kbds.length).toBeGreaterThanOrEqual(3);
    });

    it(`filters by the search query`, async () => {
        const user = userEvent.setup();
        const mowsContext = setupContext([
            { id: `greet`, combos: [`mod+g`] },
            { id: `submit`, combos: [`mod+enter`] }
        ]);
        renderEditor(mowsContext);
        const input = screen.getByRole(`searchbox`);
        await user.type(input, `gree`);
        expect(screen.getByText(`greet`)).toBeInTheDocument();
        expect(screen.queryByText(`submit`)).not.toBeInTheDocument();
    });

    it(`shows the empty state when no actions match`, async () => {
        const user = userEvent.setup();
        const mowsContext = setupContext([{ id: `greet`, combos: [`mod+g`] }]);
        renderEditor(mowsContext);
        await user.type(screen.getByRole(`searchbox`), `xxxxx`);
        expect(screen.queryByText(`greet`)).not.toBeInTheDocument();
    });

    it(`re-renders when the hotkey config changes from outside the component`, () => {
        const mowsContext = setupContext([{ id: `act`, combos: [`mod+a`] }]);
        const { container } = renderEditor(mowsContext);
        const before = container.querySelectorAll(`kbd`).length;
        expect(before).toBeGreaterThan(0);

        // A mutation made directly on the manager (a second editor instance,
        // a settings import, an undo) must refresh this view via subscribe().
        act(() => {
            mowsContext.hotkeyManager.updateHotkey(`act`, [`mod+a`, `mod+b`]);
        });

        // A second combo now renders, proving the external change was picked up.
        expect(container.querySelectorAll(`kbd`).length).toBeGreaterThan(before);
    });

    it(`gives the per-hotkey icon buttons accessible names, not just titles`, () => {
        const mowsContext = setupContext([{ id: `act`, combos: [`mod+a`] }]);
        renderEditor(mowsContext);
        expect(screen.getByRole(`button`, { name: baseEn.keyboardShortcuts.edit })).toBeVisible();
        expect(screen.getByRole(`button`, { name: baseEn.keyboardShortcuts.reset })).toBeVisible();
        expect(
            screen.getByRole(`button`, { name: baseEn.keyboardShortcuts.delete })
        ).toBeVisible();
    });

    it(`labels the recording field with a translated name inside a <label>`, async () => {
        const user = userEvent.setup();
        const mowsContext = setupContext([{ id: `act` }]);
        renderEditor(mowsContext);
        await user.click(screen.getByRole(`button`, { name: baseEn.keyboardShortcuts.addHotkeyButton }));
        const input = screen.getByLabelText(
            baseEn.keyboardShortcuts.hotkeyDialog.recordingFieldAriaLabel
        );
        expect(input).toBeInTheDocument();
        // Native label association (replaces the old click-to-focus <div>).
        expect(input.closest(`label`)).not.toBeNull();
    });

    it(`announces a hotkey conflict through an alert region`, async () => {
        const user = userEvent.setup();
        const mowsContext = setupContext([{ id: `aaa`, combos: [`mod+a`] }, { id: `zzz` }]);
        renderEditor(mowsContext);
        // Open the add dialog for `zzz` (second Add-hotkey button).
        const addButtons = screen.getAllByRole(`button`, {
            name: baseEn.keyboardShortcuts.addHotkeyButton
        });
        await user.click(addButtons[1]);
        const input = screen.getByLabelText(
            baseEn.keyboardShortcuts.hotkeyDialog.recordingFieldAriaLabel
        );
        fireEvent.keyDown(input, { key: `a`, ctrlKey: true });
        fireEvent.keyUp(input, { key: `a`, ctrlKey: true });
        const alert = screen.getByRole(`alert`);
        expect(alert).toHaveTextContent(`aaa`);
    });
});
