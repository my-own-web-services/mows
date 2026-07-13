import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import baseEn from "../../../lib/languages/en-US/default";
import { MowsContext, type MowsContextType } from "../../../lib/mowsContext/MowsContext";
import KeyComboDisplay from "./KeyComboDisplay";

const mowsContext = { t: baseEn } as unknown as MowsContextType;

const renderCombo = (combo: string) =>
    render(
        <MowsContext.Provider value={mowsContext}>
            <KeyComboDisplay keyCombo={combo} />
        </MowsContext.Provider>
    );

const renderVariant = (combo: string, variant: `default` | `transparent`) =>
    render(
        <MowsContext.Provider value={mowsContext}>
            <KeyComboDisplay keyCombo={combo} variant={variant} />
        </MowsContext.Provider>
    );

describe(`KeyComboDisplay`, () => {
    it(`renders each segment in its own <kbd>`, () => {
        const { container } = renderCombo(`mod+shift+p`);
        const kbds = container.querySelectorAll(`kbd`);
        expect(kbds.length).toBe(3);
    });

    it(`renders alphabetic keys uppercased`, () => {
        const { container } = renderCombo(`k`);
        const kbd = container.querySelector(`kbd`);
        expect(kbd?.textContent?.trim()).toBe(`K`);
    });

    it(`renders modifiers as translated words on non-Mac (default jsdom platform)`, () => {
        const { container } = renderCombo(`ctrl`);
        const kbd = container.querySelector(`kbd`);
        expect(kbd?.textContent).toMatch(/Ctrl/i);
    });

    it(`renders an icon for universal-icon keys (e.g. enter → arrow-return)`, () => {
        const { container } = renderCombo(`enter`);
        const svg = container.querySelector(`kbd svg`);
        expect(svg).not.toBeNull();
    });

    it(`renders arrowup as an icon, not text`, () => {
        const { container } = renderCombo(`arrowup`);
        const svg = container.querySelector(`kbd svg`);
        expect(svg).not.toBeNull();
    });

    it(`gives icon-only keycaps a visually-hidden text alternative (a11y)`, () => {
        // shift+enter renders as two icon glyphs; without an sr-only label a
        // screen reader would hear only the visible "+" separator.
        const { container } = renderCombo(`shift+enter`);
        const kbds = container.querySelectorAll(`kbd`);
        expect(kbds.length).toBe(2);
        const srTexts = Array.from(container.querySelectorAll(`kbd .sr-only`)).map((el) =>
            el.textContent
        );
        expect(srTexts).toContain(baseEn.keys.shift);
        expect(srTexts).toContain(baseEn.keys.enter);
        // The decorative glyph itself stays hidden from assistive tech.
        expect(container.querySelector(`kbd svg`)?.getAttribute(`aria-hidden`)).toBe(`true`);
    });

    it(`labels arrow-key icons with the translated direction (a11y)`, () => {
        const { container } = renderCombo(`arrowleft`);
        const sr = container.querySelector(`kbd .sr-only`);
        expect(sr?.textContent).toBe(baseEn.keys.arrowLeft);
    });

    it(`splits compound combos with a "+" separator between kbds`, () => {
        const { container } = renderCombo(`mod+k`);
        expect(container.textContent).toMatch(/\+/);
    });

    it(`renders escape as a translated word`, () => {
        const { container } = renderCombo(`escape`);
        expect(container.textContent?.toLowerCase()).toMatch(/esc/);
    });

    it(`default variant keeps the filled muted keycap (bg + border)`, () => {
        const { container } = renderVariant(`b`, `default`);
        const kbd = container.querySelector(`kbd`);
        expect(kbd?.className).toMatch(/bg-muted/);
        expect(kbd?.className).toMatch(/\bborder\b/);
    });

    it(`omitting the variant renders the default filled keycap (backward compatible)`, () => {
        const { container } = renderCombo(`b`);
        const kbd = container.querySelector(`kbd`);
        expect(kbd?.className).toMatch(/bg-muted/);
    });

    it(`transparent variant has no background but a currentColor outline that inherits colour`, () => {
        const { container } = renderVariant(`b`, `transparent`);
        const kbd = container.querySelector(`kbd`);
        expect(kbd?.className).not.toMatch(/bg-muted/);
        expect(kbd?.className).toMatch(/bg-transparent/);
        // A subtle keycap OUTLINE that inherits the parent's colour (so it reads as
        // a KEY on a coloured/outline button), not a plain-text hint (#173).
        expect(kbd?.className).toMatch(/\bborder\b/);
        expect(kbd?.className).toMatch(/border-current/);
        // No filled muted text colour — text inherits the parent (e.g. a button).
        expect(kbd?.className).not.toMatch(/text-muted-foreground/);
        // The key glyph is still rendered.
        expect(kbd?.textContent?.trim()).toBe(`B`);
    });
});
