import "@testing-library/jest-dom/vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultCodeThemes } from "../../../lib/codeThemes";
import baseEn from "../../../lib/languages/en-US/default";
import { ActionManager } from "../../../lib/mowsContext/ActionManager";
import { HotkeyManager } from "../../../lib/mowsContext/HotkeyManager";
import {
    defaultCodeEditorSettings,
    defaultToastSettings,
    MowsContext,
    type MowsContextType
} from "../../../lib/mowsContext/MowsContext";
import type { MowsTheme } from "../../../lib/themes";
import ThemePicker from "./ThemePicker";

const THEMES: MowsTheme[] = [
    { id: `light`, name: `Light` },
    { id: `dark`, name: `Dark` },
    { id: `system`, name: `System` }
];

const buildContext = (setTheme = vi.fn()): MowsContextType => {
    const am = new ActionManager({ recentActionsStorageKey: `t`, maxRecentActions: 5 });
    const hm = new HotkeyManager(am, { configStorageKey: `t-hk`, defaultHotkeys: {} });
    return {

        auth: {} as never,
        authConfigured: false,
        mowsUser: null,
        storagePrefix: `test`,
        setTheme,
        currentTheme: THEMES[0]!,
        setLanguage: () => undefined,
        t: baseEn,
        currentLanguage: undefined,
        themes: THEMES,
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

describe(`ThemePicker`, () => {
    let originalMatchMedia: typeof window.matchMedia;
    beforeEach(() => {
        originalMatchMedia = window.matchMedia;
        window.matchMedia = ((query: string) => ({
            matches: false,
            media: query,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            addListener: () => undefined,
            removeListener: () => undefined,
            onchange: null,
            dispatchEvent: () => false
        })) as unknown as typeof window.matchMedia;
    });
    afterEach(() => {
        window.matchMedia = originalMatchMedia;
    });

    it(`lists every theme in standalone mode`, () => {
        render(
            <MowsContext.Provider value={buildContext()}>
                <ThemePicker standalone />
            </MowsContext.Provider>
        );
        expect(screen.getByText(`Light`)).toBeInTheDocument();
        expect(screen.getByText(`Dark`)).toBeInTheDocument();
        expect(screen.getByText(`System`)).toBeInTheDocument();
    });

    it(`fires setTheme on the surrounding context when a theme is picked`, async () => {
        const user = userEvent.setup();
        const setTheme = vi.fn();
        render(
            <MowsContext.Provider value={buildContext(setTheme)}>
                <ThemePicker standalone />
            </MowsContext.Provider>
        );
        await user.click(screen.getByText(`Dark`));
        expect(setTheme).toHaveBeenCalledWith(THEMES[1]);
    });

    it(`renders the popover trigger with the current theme by default`, () => {
        render(
            <MowsContext.Provider value={buildContext()}>
                <ThemePicker />
            </MowsContext.Provider>
        );
        const trigger = screen.getByTitle(baseEn.themePicker.selectTheme);
        expect(trigger).toHaveTextContent(`Light`);
    });

    it(`updates the System hint reactively when the OS colour scheme changes`, () => {
        // Controllable matchMedia mock that captures the `change` listener so
        // the test can flip the OS preference and fire the event, proving the
        // hint is subscribed (not read once during render).
        let changeListener: (() => void) | null = null;
        let dark = false;
        window.matchMedia = ((query: string) => ({
            get matches() {
                return dark;
            },
            media: query,
            addEventListener: (_type: string, cb: () => void) => {
                changeListener = cb;
            },
            removeEventListener: () => {
                changeListener = null;
            },
            addListener: () => undefined,
            removeListener: () => undefined,
            onchange: null,
            dispatchEvent: () => false
        })) as unknown as typeof window.matchMedia;

        render(
            <MowsContext.Provider value={buildContext()}>
                <ThemePicker standalone />
            </MowsContext.Provider>
        );
        expect(screen.getByText(`(${baseEn.themePicker.systemThemeLight})`)).toBeInTheDocument();

        dark = true;
        act(() => {
            changeListener?.();
        });
        expect(screen.getByText(`(${baseEn.themePicker.systemThemeDark})`)).toBeInTheDocument();
    });

    it(`renders the system theme hint using the translation contract, not a raw string`, () => {
        // Verify that the System row hint is driven by t.themePicker.systemThemeLight /
        // systemThemeDark and not a hardcoded English literal.
        render(
            <MowsContext.Provider value={buildContext()}>
                <ThemePicker standalone />
            </MowsContext.Provider>
        );
        // matchMedia.matches = false (mocked in beforeEach) → systemThemeLight
        expect(
            screen.getByText(`(${baseEn.themePicker.systemThemeLight})`)
        ).toBeInTheDocument();
    });

    it(`fires onValueChange only on selection and reports open/close via onOpenChange`, async () => {
        const user = userEvent.setup();
        const onValueChange = vi.fn();
        const onOpenChange = vi.fn();
        render(
            <MowsContext.Provider value={buildContext()}>
                <ThemePicker onValueChange={onValueChange} onOpenChange={onOpenChange} />
            </MowsContext.Provider>
        );
        await user.click(screen.getByTitle(baseEn.themePicker.selectTheme));
        expect(onOpenChange).toHaveBeenLastCalledWith(true);

        await user.click(screen.getByText(`Dark`));
        // Selection surfaces the concrete theme...
        expect(onValueChange).toHaveBeenCalledWith(THEMES[1]);
        // ...and never a bogus `undefined` close sentinel.
        expect(onValueChange).not.toHaveBeenCalledWith(undefined);
        // Closing after the pick is reported through onOpenChange(false).
        expect(onOpenChange).toHaveBeenLastCalledWith(false);
    });
});
