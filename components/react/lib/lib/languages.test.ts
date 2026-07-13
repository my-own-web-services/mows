import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveLanguage, type Language, type Translation } from "./languages";

const lang = (code: string, dir?: `ltr` | `rtl`): Language => ({
    code,
    originalName: code,
    englishName: code,
    emoji: `🏳️`,
    dir,
    import: async () => ({ default: {} as Translation })
});

const setBrowserLanguage = (value: string) => {
    Object.defineProperty(navigator, `language`, { value, configurable: true });
};

describe(`resolveLanguage`, () => {
    let original: PropertyDescriptor | undefined;

    beforeEach(() => {
        original = Object.getOwnPropertyDescriptor(navigator, `language`);
    });

    afterEach(() => {
        if (original) Object.defineProperty(navigator, `language`, original);
    });

    it(`returns the exact match for a stored code`, () => {
        const langs = [lang(`en-US`), lang(`de`)];
        expect(resolveLanguage(langs, `de`).code).toBe(`de`);
    });

    it(`matches case-insensitively`, () => {
        const langs = [lang(`en-US`), lang(`de-DE`)];
        expect(resolveLanguage(langs, `DE-de`).code).toBe(`de-DE`);
    });

    it(`matches a bare stored subtag against a region-tagged language (de → de-DE)`, () => {
        const langs = [lang(`en-US`), lang(`de-DE`)];
        expect(resolveLanguage(langs, `de`).code).toBe(`de-DE`);
    });

    it(`matches a region-tagged browser locale against a bare language (de-AT → de)`, () => {
        setBrowserLanguage(`de-AT`);
        const langs = [lang(`en-US`), lang(`de`)];
        expect(resolveLanguage(langs, undefined).code).toBe(`de`);
    });

    it(`falls back to the first language instead of crashing when en-US is absent`, () => {
        // App ships only German; browser is French — historically this hit a
        // non-null assertion on a missing en-US and threw a TypeError.
        setBrowserLanguage(`fr-FR`);
        const langs = [lang(`de`)];
        expect(resolveLanguage(langs, undefined).code).toBe(`de`);
    });

    it(`prefers en-US as the browser fallback when present but unmatched`, () => {
        setBrowserLanguage(`fr-FR`);
        const langs = [lang(`de`), lang(`en-US`)];
        expect(resolveLanguage(langs, undefined).code).toBe(`en-US`);
    });

    it(`throws a descriptive error for an empty languages list`, () => {
        expect(() => resolveLanguage([], `de`)).toThrow(/non-empty/);
    });
});
