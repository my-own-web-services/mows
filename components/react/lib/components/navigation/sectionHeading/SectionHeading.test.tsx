import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SectionHeading } from "./SectionHeading";

beforeEach(() => {
    document.body.innerHTML = ``;
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
    window.history.replaceState(null, ``, ` `);
});

describe(`SectionHeading`, () => {
    it(`renders the requested heading level with the given id`, () => {
        render(
            <SectionHeading id={`alpha`} level={3}>
                Alpha
            </SectionHeading>
        );
        const heading = screen.getByRole(`heading`, { name: `Alpha`, level: 3 });
        expect(heading).toHaveAttribute(`id`, `alpha`);
    });

    it(`defaults to h2`, () => {
        render(<SectionHeading id={`x`}>X</SectionHeading>);
        expect(screen.getByRole(`heading`, { level: 2, name: `X` })).toBeInTheDocument();
    });

    it(`wraps the text in an anchor with the matching href`, () => {
        render(<SectionHeading id={`alpha`}>Alpha</SectionHeading>);
        const link = screen.getByRole(`link`, { name: `Alpha` });
        expect(link).toHaveAttribute(`href`, `#alpha`);
    });

    it(`pushes the id to the URL on click`, async () => {
        const user = userEvent.setup();
        render(<SectionHeading id={`alpha`}>Alpha</SectionHeading>);
        await user.click(screen.getByRole(`link`, { name: `Alpha` }));
        expect(window.location.hash).toBe(`#alpha`);
    });

    it(`does not push a duplicate history entry when the hash is already current`, async () => {
        window.history.replaceState(null, ``, `#alpha`);
        const spy = vi.spyOn(window.history, `pushState`);
        const user = userEvent.setup();
        render(<SectionHeading id={`alpha`}>Alpha</SectionHeading>);
        await user.click(screen.getByRole(`link`, { name: `Alpha` }));
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });

    it(`prevents the browser's default scroll so we can use scrollToSection`, async () => {
        const user = userEvent.setup();
        render(<SectionHeading id={`alpha`}>Alpha</SectionHeading>);
        await user.click(screen.getByRole(`link`, { name: `Alpha` }));
        // scrollToSection silently returns false when the id isn't on the
        // page; the explicit assertion here is that the click doesn't
        // throw and the URL is still updated.
        expect(window.location.hash).toBe(`#alpha`);
    });

    it(`underlines the heading text on hover`, () => {
        render(<SectionHeading id={`alpha`}>Alpha</SectionHeading>);
        const link = screen.getByRole(`link`, { name: /Alpha/ });
        // The anchor wraps only the title text now, so hover:underline
        // lives directly on it. The "#" marker is a sibling and is never
        // underlined because it sits outside the link entirely.
        expect(link.className).toMatch(/hover:underline/);
    });

    it(`only the title text is clickable — the hash marker icon sits outside the anchor`, () => {
        render(<SectionHeading id={`alpha`}>Alpha</SectionHeading>);
        const link = screen.getByRole(`link`, { name: /Alpha/ });
        // The link wraps only the title; the Hash icon must NOT be inside it.
        const svgInsideLink = link.querySelector(`svg`);
        expect(svgInsideLink).toBeNull();
        // …but the marker (a lucide Hash SVG icon) exists as the link's sibling.
        const heading = link.closest(`h1,h2,h3,h4,h5,h6`)!;
        const marker = heading.querySelector(`svg`);
        expect(marker).toBeTruthy();
        expect(marker?.getAttribute(`aria-hidden`)).toBe(`true`);
        // The SVG itself carries the visibility and colour classes.
        const markerClass = marker?.className.baseVal ?? ``;
        expect(markerClass).toMatch(/opacity-0/);
        expect(markerClass).toMatch(/group-hover:opacity-100/);
        expect(markerClass).toMatch(/text-muted-foreground\/40/);
    });

    describe(`prefers-reduced-motion via SectionHeading`, () => {

        it(`clicks use "auto" scroll when the user prefers reduced motion`, async () => {
            // SectionHeading calls scrollToSection with the default "smooth"
            // behavior; that should be downgraded when matchMedia reports
            // prefers-reduced-motion: reduce.
            vi.spyOn(window, `matchMedia`).mockImplementation((query) => ({
                matches: query === `(prefers-reduced-motion: reduce)`,
                media: query,
                onchange: null,
                addListener: vi.fn(),
                removeListener: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                dispatchEvent: vi.fn()
            }));

            // Put a matching element in the DOM so scrollToSection fires.
            document.body.innerHTML = `<section id="alpha" style="height:600px">alpha</section>`;

            const user = userEvent.setup();
            render(<SectionHeading id={`alpha`}>Alpha</SectionHeading>);
            await user.click(screen.getByRole(`link`, { name: `Alpha` }));

            const opts = (window.scrollTo as ReturnType<typeof vi.fn>).mock
                .calls[0]?.[0] as ScrollToOptions | undefined;
            expect(opts?.behavior).toBe(`auto`);

            vi.restoreAllMocks();
        });
    });
});
