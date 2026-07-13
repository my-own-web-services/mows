import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Language, Translation } from "../languages";
import { MowsProvider, useMows } from "./MowsContext";

const makeLanguage = (code: string, dir?: `ltr` | `rtl`): Language => ({
    code,
    originalName: code,
    englishName: code,
    emoji: `🏳️`,
    dir,
    import: async () => ({ default: {} as Translation })
});

const LANGUAGES: Language[] = [makeLanguage(`en-US`), makeLanguage(`ar`, `rtl`)];

const Switcher = () => {
    const mows = useMows();
    const ar = mows.languages.find((l) => l.code === `ar`)!;
    const en = mows.languages.find((l) => l.code === `en-US`)!;
    return (
        <div>
            <span data-testid={`current`}>{mows.currentLanguage?.code}</span>
            <button type={`button`} onClick={() => void mows.setLanguage(ar)}>
                to-ar
            </button>
            <button type={`button`} onClick={() => void mows.setLanguage(en)}>
                to-en
            </button>
        </div>
    );
};

describe(`MowsProvider document language reflection`, () => {
    let originalBrowserLang: PropertyDescriptor | undefined;

    beforeEach(() => {
        localStorage.clear();
        originalBrowserLang = Object.getOwnPropertyDescriptor(navigator, `language`);
        Object.defineProperty(navigator, `language`, { value: `en-US`, configurable: true });
        document.documentElement.removeAttribute(`dir`);
        document.documentElement.removeAttribute(`lang`);
    });

    afterEach(() => {
        if (originalBrowserLang) {
            Object.defineProperty(navigator, `language`, originalBrowserLang);
        }
        localStorage.clear();
    });

    it(`sets <html lang> from the initial language on mount`, () => {
        render(
            <MowsProvider storagePrefix={`doclang-init`} languages={LANGUAGES} dnd={false}>
                <Switcher />
            </MowsProvider>
        );
        expect(document.documentElement.lang).toBe(`en-US`);
        expect(document.documentElement.dir).toBe(`ltr`);
    });

    it(`updates <html lang> and <html dir> when switching to an RTL language`, async () => {
        render(
            <MowsProvider storagePrefix={`doclang-switch`} languages={LANGUAGES} dnd={false}>
                <Switcher />
            </MowsProvider>
        );
        await userEvent.click(screen.getByText(`to-ar`));
        expect(document.documentElement.lang).toBe(`ar`);
        expect(document.documentElement.dir).toBe(`rtl`);

        // Switching back to an LTR language resets dir.
        await userEvent.click(screen.getByText(`to-en`));
        expect(document.documentElement.lang).toBe(`en-US`);
        expect(document.documentElement.dir).toBe(`ltr`);
    });
});
