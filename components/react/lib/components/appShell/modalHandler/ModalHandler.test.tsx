import "@testing-library/jest-dom/vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultCodeThemes } from "../../../lib/codeThemes";
import baseEn from "../../../lib/languages/en-US/default";
import { ActionManager } from "../../../lib/mowsContext/ActionManager";
import { CoreModalTypes } from "../../../lib/mowsContext/coreActions";
import { HotkeyManager } from "../../../lib/mowsContext/HotkeyManager";
import {
    defaultCodeEditorSettings,
    defaultToastSettings,
    MowsContext,
    type MowsContextType
} from "../../../lib/mowsContext/MowsContext";
import ModalHandler, { type ModalEntry } from "./ModalHandler";
import {
    requestAlert,
    requestConfirm,
    requestPrompt,
    __resetImperativeRequestsForTests
} from "./imperativeRequests";

const buildContext = (
    currentlyOpenModal: string | undefined,
    changeActiveModal = vi.fn()
): MowsContextType => {
    const am = new ActionManager({ recentActionsStorageKey: `t`, maxRecentActions: 5 });
    const hm = new HotkeyManager(am, { configStorageKey: `t-hk`, defaultHotkeys: {} });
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
        themes: [{ id: `light`, name: `Light` }],
        languages: [],
        actionManager: am,
        hotkeyManager: hm,
        currentlyOpenModal,
        changeActiveModal,
        codeThemes: defaultCodeThemes,
        currentCodeTheme: defaultCodeThemes[0],
        setCodeTheme: () => undefined,
        codeEditorSettings: defaultCodeEditorSettings,
        setCodeEditorSettings: () => undefined,
        toastSettings: defaultToastSettings,
        setToastSettings: () => undefined
    } as unknown as MowsContextType;
};

describe(`ModalHandler`, () => {
    it(`renders nothing visible when no modal is active`, () => {
        render(
            <MowsContext.Provider value={buildContext(undefined)}>
                <ModalHandler />
            </MowsContext.Provider>
        );
        expect(screen.queryByRole(`dialog`)).not.toBeInTheDocument();
    });

    it(`renders the theme-selector dialog when modal=themeSelector`, () => {
        render(
            <MowsContext.Provider value={buildContext(CoreModalTypes.themeSelector)}>
                <ModalHandler />
            </MowsContext.Provider>
        );
        const dialog = screen.getByRole(`dialog`);
        expect(dialog).toBeInTheDocument();
        expect(dialog).toHaveTextContent(baseEn.themePicker.title);
    });

    it(`renders the language-selector dialog when modal=languageSelector`, () => {
        render(
            <MowsContext.Provider value={buildContext(CoreModalTypes.languageSelector)}>
                <ModalHandler />
            </MowsContext.Provider>
        );
        const dialog = screen.getByRole(`dialog`);
        expect(dialog).toHaveTextContent(baseEn.languagePicker.title);
    });

    it(`renders the keyboard-shortcut editor when modal=keyboardShortcutEditor`, () => {
        render(
            <MowsContext.Provider value={buildContext(CoreModalTypes.keyboardShortcutEditor)}>
                <ModalHandler />
            </MowsContext.Provider>
        );
        const dialog = screen.getByRole(`dialog`);
        expect(dialog).toHaveTextContent(baseEn.keyboardShortcuts.title);
    });

    it(`renders the dev-tools panel when modal=devTools`, () => {
        render(
            <MowsContext.Provider value={buildContext(CoreModalTypes.devTools)}>
                <ModalHandler />
            </MowsContext.Provider>
        );
        const dialog = screen.getByRole(`dialog`);
        expect(dialog).toHaveTextContent(baseEn.devTools.title);
        // The panel's Tasks section heading proves DevToolsPanel mounted.
        expect(dialog).toHaveTextContent(baseEn.devPanel.tasks.title);
    });

    it(`renders a custom modal via extraModals`, () => {
        const extra: Record<string, ModalEntry> = {
            myCustom: { component: () => <div data-testid={`custom`}>hello</div> }
        };
        render(
            <MowsContext.Provider value={buildContext(`myCustom`)}>
                <ModalHandler extraModals={extra} />
            </MowsContext.Provider>
        );
        expect(screen.getByTestId(`custom`)).toBeInTheDocument();
    });
});

describe(`ModalHandler — imperative API`, () => {
    afterEach(() => {
        __resetImperativeRequestsForTests();
    });

    const renderHandler = () =>
        render(
            <MowsContext.Provider value={buildContext(undefined)}>
                <ModalHandler />
            </MowsContext.Provider>
        );

    it(`requestConfirm resolves true after clicking the confirm button`, async () => {
        const user = userEvent.setup();
        renderHandler();

        let result: boolean | undefined;
        act(() => {
            requestConfirm({ title: `Delete file?` }).then((ok) => {
                result = ok;
            });
        });

        expect(await screen.findByRole(`dialog`)).toBeInTheDocument();
        expect(screen.getByText(`Delete file?`)).toBeInTheDocument();

        await user.click(screen.getByRole(`button`, { name: baseEn.modalHandler.imperative.confirmDefault }));
        expect(result).toBe(true);
    });

    it(`requestAlert resolves after clicking dismiss`, async () => {
        const user = userEvent.setup();
        renderHandler();

        let resolved = false;
        act(() => {
            requestAlert({ title: `Upload complete`, severity: `success` }).then(() => {
                resolved = true;
            });
        });

        expect(await screen.findByRole(`dialog`)).toBeInTheDocument();

        await user.click(screen.getByRole(`button`, { name: baseEn.modalHandler.imperative.dismissDefault }));
        expect(resolved).toBe(true);
    });

    it(`requestPrompt resolves with the entered value`, async () => {
        const user = userEvent.setup();
        renderHandler();

        let result: string | null | undefined;
        act(() => {
            requestPrompt({ title: `Enter name`, initial: `` }).then((v) => {
                result = v;
            });
        });

        expect(await screen.findByRole(`dialog`)).toBeInTheDocument();
        const input = screen.getByRole(`textbox`);
        await user.clear(input);
        await user.type(input, `my-scene`);

        await user.click(screen.getByRole(`button`, { name: baseEn.modalHandler.imperative.confirmDefault }));
        expect(result).toBe(`my-scene`);
    });

    it(`queued imperative requests are shown one at a time`, async () => {
        const user = userEvent.setup();
        renderHandler();

        const results: boolean[] = [];
        act(() => {
            requestConfirm({ title: `First question` }).then((ok) => results.push(ok));
            requestConfirm({ title: `Second question` }).then((ok) => results.push(ok));
        });

        // Only the first dialog should be visible.
        expect(await screen.findByText(`First question`)).toBeInTheDocument();
        expect(screen.queryByText(`Second question`)).not.toBeInTheDocument();

        await user.click(screen.getByRole(`button`, { name: baseEn.modalHandler.imperative.confirmDefault }));

        // Now the second dialog should appear.
        expect(await screen.findByText(`Second question`)).toBeInTheDocument();
        expect(results).toEqual([true]);

        await user.click(screen.getByRole(`button`, { name: baseEn.modalHandler.imperative.confirmDefault }));
        expect(results).toEqual([true, true]);
    });
});
