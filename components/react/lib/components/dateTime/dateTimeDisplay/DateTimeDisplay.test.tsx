import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { defaultCodeThemes } from "../../../lib/codeThemes";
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
import DateTimeDisplay from "./DateTimeDisplay";

const buildContext = (): MowsContextType => {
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
        // DateTimeDisplay never reads `auth`; a truthful no-auth stub keeps the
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
        currentCodeTheme: defaultCodeThemes[0],
        setCodeTheme: () => undefined,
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

const renderWithCtx = (ui: ReactNode) =>
    render(
        <MowsContext.Provider value={buildContext()}>{ui}</MowsContext.Provider>
    );

describe(`DateTimeDisplay`, () => {
    // Regression: previously called `new Intl.DateTimeDisplayFormat(...)`
    // which is not a real API and threw `TypeError: Intl.DateTimeDisplayFormat
    // is not a constructor` on first render, blanking the whole demo page.
    it(`renders a formatted timestamp without throwing`, () => {
        const { container } = renderWithCtx(
            <DateTimeDisplay timestampMilliseconds={Date.UTC(2026, 0, 15, 9, 30, 0)} />
        );
        const out = container.querySelector(`.DateTimeDisplay`)?.textContent ?? ``;
        // Output is locale/timezone dependent — assert only that
        // `Intl.DateTimeFormat` produced a non-empty result containing the
        // year, which is enough to prove the constructor didn't throw.
        expect(out).toMatch(/2026/);
    });

    it(`renders a naive UTC datetime when utcTime is set`, () => {
        const { container } = renderWithCtx(
            <DateTimeDisplay dateTimeNaive={`2026-01-15 09:30:00`} utcTime />
        );
        expect(container.querySelector(`.DateTimeDisplay`)?.textContent).toMatch(/2026/);
    });

    it(`reuses one cached Intl.DateTimeFormat across many renders for the same locale (PERF)`, () => {
        // Warm the module-level cache for the undefined-locale key first, then
        // assert that rendering many more leaf instances constructs no further
        // formatters. A per-render construction would grow the call count with
        // every row (the hot-path regression this guards against).
        renderWithCtx(<DateTimeDisplay timestampMilliseconds={Date.UTC(2026, 0, 1)} />);
        const spy = vi.spyOn(Intl, `DateTimeFormat`);
        try {
            renderWithCtx(
                <>
                    {Array.from({ length: 8 }, (_, i) => (
                        <DateTimeDisplay
                            key={i}
                            timestampMilliseconds={Date.UTC(2026, 0, 1 + i)}
                        />
                    ))}
                </>
            );
            expect(spy).not.toHaveBeenCalled();
        } finally {
            spy.mockRestore();
        }
    });
});
