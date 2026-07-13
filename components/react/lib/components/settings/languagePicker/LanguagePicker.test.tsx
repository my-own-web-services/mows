import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { defaultCodeThemes } from "../../../lib/codeThemes";
import type { Language } from "../../../lib/languages";
import baseEn from "../../../lib/languages/en-US/default";
import { ActionManager } from "../../../lib/mowsContext/ActionManager";
import { HotkeyManager } from "../../../lib/mowsContext/HotkeyManager";
import {
    defaultCodeEditorSettings,
    defaultToastSettings,
    MowsContext,
    type MowsContextType
} from "../../../lib/mowsContext/MowsContext";
import LanguagePicker from "./LanguagePicker";

const ENGLISH: Language = {
    code: `en-US`,
    originalName: `English`,
    englishName: `English (US)`,
    emoji: `🇺🇸`,
    import: () => Promise.reject()
};

const GERMAN: Language = {
    code: `de`,
    originalName: `Deutsch`,
    englishName: `German`,
    emoji: `🇩🇪`,
    import: () => Promise.reject()
};

const buildContext = (setLanguage = vi.fn()): MowsContextType => {
    const am = new ActionManager({ recentActionsStorageKey: `t`, maxRecentActions: 5 });
    const hm = new HotkeyManager(am, { configStorageKey: `t-hk`, defaultHotkeys: {} });
    return {

        auth: {} as never,
        authConfigured: false,
        mowsUser: null,
        storagePrefix: `test`,
        setTheme: async () => undefined,
        currentTheme: { id: `light`, name: `Light` },
        setLanguage,
        t: baseEn,
        currentLanguage: ENGLISH,
        themes: [],
        languages: [ENGLISH, GERMAN],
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

const renderPicker = (
    opts: { setLanguage?: ReturnType<typeof vi.fn>; standalone?: boolean } = {}
) => {
    const setLanguage = opts.setLanguage ?? vi.fn();
    const mowsContext = buildContext(setLanguage);
    return {
        setLanguage,
        ...render(
            <MowsContext.Provider value={mowsContext}>
                <LanguagePicker standalone={opts.standalone} />
            </MowsContext.Provider>
        )
    };
};

describe(`LanguagePicker`, () => {
    it(`lists every language in standalone mode`, () => {
        renderPicker({ standalone: true });
        expect(screen.getByText(`English`)).toBeInTheDocument();
        expect(screen.getByText(`Deutsch`)).toBeInTheDocument();
    });

    it(`fires setLanguage on the surrounding context when a language is picked`, async () => {
        const user = userEvent.setup();
        const { setLanguage } = renderPicker({ standalone: true });
        await user.click(screen.getByText(`Deutsch`));
        expect(setLanguage).toHaveBeenCalledWith(GERMAN);
    });

    it(`renders the popover trigger with the current language by default`, () => {
        renderPicker();
        // The trigger displays the originalName + emoji of the currentLanguage.
        const trigger = screen.getByTitle(baseEn.languagePicker.selectLanguage);
        expect(trigger).toHaveTextContent(`English`);
    });

    it(`hides the flag emoji from screen readers via aria-hidden`, () => {
        renderPicker({ standalone: true });
        // The emoji span must carry aria-hidden so screen readers don't announce
        // "flag: Germany Deutsch" — the adjacent originalName already names the language.
        const emojiSpans = document.querySelectorAll(`span[aria-hidden="true"]`);
        expect(emojiSpans.length).toBeGreaterThan(0);
    });

    it(`shows the systemLanguage translation string next to the browser locale language`, async () => {
        // Override navigator.language so the ENGLISH entry matches the "system" locale.
        const originalLanguage = Object.getOwnPropertyDescriptor(navigator, `language`);
        Object.defineProperty(navigator, `language`, { value: `en-US`, configurable: true });

        const user = userEvent.setup();
        const { setLanguage: _sl, ...renderResult } = renderPicker();
        // Open the popover.
        await user.click(
            renderResult.getByTitle(baseEn.languagePicker.selectLanguage)
        );
        // The "(system)" tag (baseEn.languagePicker.systemLanguage) must appear in the popover.
        expect(renderResult.getByText(baseEn.languagePicker.systemLanguage)).toBeInTheDocument();

        // Restore.
        if (originalLanguage) {
            Object.defineProperty(navigator, `language`, originalLanguage);
        }
    });

    it(`does not accept a value prop (removed silent no-op)`, () => {
        // LanguagePickerProps no longer declares `value` — passing it now lands in
        // ...rest on the trigger div (harmless) rather than silently shadowing state.
        // This test verifies the component still renders correctly without the prop.
        renderPicker({ standalone: true });
        expect(screen.getByText(`English`)).toBeInTheDocument();
    });

    it(`fires onValueChange only on selection and reports open/close via onOpenChange`, async () => {
        const user = userEvent.setup();
        const onValueChange = vi.fn();
        const onOpenChange = vi.fn();
        render(
            <MowsContext.Provider value={buildContext()}>
                <LanguagePicker onValueChange={onValueChange} onOpenChange={onOpenChange} />
            </MowsContext.Provider>
        );
        await user.click(screen.getByTitle(baseEn.languagePicker.selectLanguage));
        expect(onOpenChange).toHaveBeenLastCalledWith(true);

        await user.click(screen.getByText(`Deutsch`));
        // Selection surfaces the concrete language...
        expect(onValueChange).toHaveBeenCalledWith(GERMAN);
        // ...and never a bogus `undefined` close sentinel.
        expect(onValueChange).not.toHaveBeenCalledWith(undefined);
        // Closing after the pick is reported through onOpenChange(false).
        expect(onOpenChange).toHaveBeenLastCalledWith(false);
    });
});
