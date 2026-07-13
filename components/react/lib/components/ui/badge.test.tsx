import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Badge } from "./badge";

describe(`Badge`, () => {
    it(`renders its children`, () => {
        render(<Badge>hello</Badge>);
        expect(screen.getByText(`hello`)).toBeInTheDocument();
    });

    it(`applies the default variant when none is provided`, () => {
        render(<Badge>default</Badge>);
        const el = screen.getByText(`default`);
        expect(el.className).toMatch(/bg-primary/);
        expect(el.className).toMatch(/text-primary-foreground/);
    });

    it.each([
        [`secondary`, /bg-secondary/, /text-secondary-foreground/],
        [`destructive`, /bg-destructive/, /text-destructive-foreground/],
        [`outline`, /text-foreground/, /text-foreground/],
        [`success`, /bg-emerald-500\/20/, /text-emerald-800/],
        [`warning`, /bg-amber-500\/20/, /text-amber-800/],
        [`info`, /bg-sky-500\/20/, /text-sky-800/],
        [`muted`, /bg-muted/, /text-muted-foreground/]
    ] as const)(`applies %s variant classes`, (variant, bg, fg) => {
        render(<Badge variant={variant}>{variant}</Badge>);
        const el = screen.getByText(variant);
        expect(el.className).toMatch(bg);
        expect(el.className).toMatch(fg);
    });

    // Guards the WCAG AA contrast fix: status variants must carry a
    // theme-split text shade (dark -800 for light mode, bright -400/-300 for
    // dark mode). A single -500 literal fails the axe contrast gate on the
    // near-white light-mode /20 tint.
    it.each([
        [`success`, /dark:text-emerald-400/],
        [`warning`, /dark:text-amber-400/],
        [`info`, /dark:text-sky-300/]
    ] as const)(`gives %s a dark-mode text shade for theme-aware contrast`, (variant, darkShade) => {
        render(<Badge variant={variant}>{variant}</Badge>);
        const el = screen.getByText(variant);
        expect(el.className).toMatch(darkShade);
        // must not fall back to the low-contrast single -500 text literal
        expect(el.className).not.toMatch(/text-(emerald|amber|sky)-500/);
    });

    it(`forwards an extra className without dropping the variant classes`, () => {
        render(<Badge className={`custom-cls`}>custom</Badge>);
        const el = screen.getByText(`custom`);
        expect(el.className).toMatch(/custom-cls/);
        expect(el.className).toMatch(/bg-primary/);
    });

    it(`forwards arbitrary HTML attributes (e.g. data-*)`, () => {
        render(<Badge data-testid={`badge-attr`}>attr</Badge>);
        expect(screen.getByTestId(`badge-attr`)).toBeInTheDocument();
    });
});
