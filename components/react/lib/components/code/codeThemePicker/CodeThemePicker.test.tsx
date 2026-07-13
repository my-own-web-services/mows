import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { defaultCodeThemes, type MowsCodeTheme } from "../../../lib/codeThemes";
import type { Translation } from "../../../lib/languages";
import enTranslation from "../../../lib/languages/en-US/default";
import { defaultMapStyles } from "../../../lib/mapStyles";
import { ActionManager } from "../../../lib/mowsContext/ActionManager";
import { createAppSettingsContextValue } from "../../../lib/mowsContext/appSettings";
import { HotkeyManager } from "../../../lib/mowsContext/HotkeyManager";
import {
    defaultCodeEditorSettings,
    defaultToastSettings,
    MowsContext,
    type MowsContextType
} from "../../../lib/mowsContext/MowsContext";
import { SettingsManager } from "../../../lib/mowsContext/SettingsManager";
import CodeThemePicker from "./CodeThemePicker";

const buildContext = (
    setCodeTheme: (theme: MowsCodeTheme) => void = () => undefined,
    currentCodeThemeId = `vs-dark`
): MowsContextType => {
    const actionManager = new ActionManager({
        recentActionsStorageKey: `test_recent_${Math.random()}`,
        maxRecentActions: 5
    });
    const hotkeyManager = new HotkeyManager(actionManager, {
        configStorageKey: `test_hk_${Math.random()}`,
        defaultHotkeys: {}
    });
    const settingsManager = new SettingsManager({ storagePrefix: `test_${Math.random().toString(36).slice(2)}` });
    const appSettings = createAppSettingsContextValue(settingsManager, null);

    return {
        // CodeThemePicker never reads `auth`; a truthful no-auth stub keeps the
        // context typed without an `any` cast.
        auth: {
            isLoading: false,
            isAuthenticated: false,
            user: null,
            signinRedirect: async () => undefined,
            signoutRedirect: async () => undefined
        },
        authConfigured: false,
        mowsUser: null,
        storagePrefix: `test`,
        setTheme: async () => undefined,
        currentTheme: { id: `light`, name: `Light` },
        setLanguage: () => undefined,
        codeEditorSettings: defaultCodeEditorSettings,
        setCodeEditorSettings: () => undefined,
        toastSettings: defaultToastSettings,
        setToastSettings: () => undefined,
        t: enTranslation as Translation,
        currentLanguage: undefined,
        themes: [],
        languages: [],
        actionManager,
        hotkeyManager,
        currentlyOpenModal: undefined,
        changeActiveModal: () => undefined,
        codeThemes: defaultCodeThemes,
        currentCodeTheme:
            defaultCodeThemes.find((c) => c.id === currentCodeThemeId) ?? defaultCodeThemes[0],
        setCodeTheme,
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

const renderWithCtx = (
    ui: ReactNode,
    setCodeTheme?: (theme: MowsCodeTheme) => void,
    currentCodeThemeId?: string
) =>
    render(
        <MowsContext.Provider value={buildContext(setCodeTheme, currentCodeThemeId)}>
            {ui}
        </MowsContext.Provider>
    );

describe(`CodeThemePicker`, () => {
    it(`shows the current code theme name`, () => {
        renderWithCtx(<CodeThemePicker />);
        expect(screen.getByText(`VS Dark`)).toBeInTheDocument();
    });

    it(`lists all theme options when opened (standalone)`, () => {
        renderWithCtx(<CodeThemePicker standalone defaultOpen />);
        expect(screen.getByText(`VS Dark`)).toBeInTheDocument();
        expect(screen.getByText(`VS Light`)).toBeInTheDocument();
        expect(screen.getByText(`High Contrast Dark`)).toBeInTheDocument();
        expect(screen.getByText(`High Contrast Light`)).toBeInTheDocument();
    });

    it(`calls setCodeTheme with the selected theme`, async () => {
        const setCodeTheme = vi.fn();
        const user = userEvent.setup();
        renderWithCtx(<CodeThemePicker standalone defaultOpen />, setCodeTheme);

        await user.click(screen.getByText(`High Contrast Dark`));

        expect(setCodeTheme).toHaveBeenCalledTimes(1);
        expect(setCodeTheme.mock.calls[0][0].id).toBe(`hc-black`);
    });

    it(`filters themes by search`, async () => {
        const user = userEvent.setup();
        renderWithCtx(<CodeThemePicker standalone defaultOpen />);

        const input = screen.getByPlaceholderText(/select code theme/i);
        await user.type(input, `high`);

        expect(screen.getByText(`High Contrast Dark`)).toBeInTheDocument();
        expect(screen.queryByText(`VS Dark`)).not.toBeInTheDocument();
    });
});
