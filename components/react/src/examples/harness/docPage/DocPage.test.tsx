import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DocPage } from "./DocPage";

// The DocPage shell must be usable from 320px up (rule 10): the content
// column and the "On this page" rail may only sit side-by-side once there
// is room for both (the `lg` breakpoint). Below that they MUST stack so the
// rail never crushes the content into a sliver on phones/tablets.
describe(`DocPage`, () => {
    it(`renders its children`, () => {
        render(
            <DocPage indexItems={[{ id: `intro`, label: `Intro` }]}>
                <section id={`intro`}>Body content</section>
            </DocPage>
        );
        expect(screen.getByText(`Body content`)).toBeInTheDocument();
    });

    it(`stacks the content column and page-index rail by default and only rows them up at lg`, () => {
        const { container } = render(
            <DocPage indexItems={[{ id: `intro`, label: `Intro` }]}>
                <section id={`intro`}>Body content</section>
            </DocPage>
        );

        const shell = container.firstElementChild;
        expect(shell).not.toBeNull();
        const classes = shell!.className;

        // Default (mobile-first) direction is a vertical stack …
        expect(classes).toContain(`flex-col`);
        // … which only becomes a horizontal split once the viewport is wide
        // enough for the sticky rail to sit beside the content.
        expect(classes).toContain(`lg:flex-row`);
        // The rail must not be sticky before it moves out of the flow, so the
        // sticky positioning is also gated behind lg.
        const aside = shell!.querySelector(`aside`);
        expect(aside).not.toBeNull();
        expect(aside!.className).toContain(`lg:sticky`);
    });
});
