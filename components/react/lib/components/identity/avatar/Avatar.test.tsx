import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Avatar from "./Avatar";

describe(`Avatar`, () => {
    it(`shows the uppercased first letter of displayName`, () => {
        render(<Avatar displayName={`alice`} />);
        expect(screen.getByText(`A`)).toBeInTheDocument();
    });

    it(`accepts non-ASCII first letters`, () => {
        render(<Avatar displayName={`über`} />);
        // Note: localeCompare uppercase of "ü" is "Ü"
        expect(screen.getByText(`Ü`)).toBeInTheDocument();
    });

    it(`renders the skeleton placeholder when displayName is omitted`, () => {
        const { container } = render(<Avatar />);
        // Skeleton renders a div with animate-pulse.
        const placeholder = container.querySelector(`.animate-pulse`);
        expect(placeholder).not.toBeNull();
    });

    it(`renders the skeleton placeholder when displayName is empty`, () => {
        const { container } = render(<Avatar displayName={``} />);
        const placeholder = container.querySelector(`.animate-pulse`);
        expect(placeholder).not.toBeNull();
    });

    it(`merges className onto the outer wrapper`, () => {
        const { container } = render(<Avatar displayName={`Bob`} className={`my-av`} />);
        const wrapper = container.firstChild as HTMLElement;
        expect(wrapper.className).toMatch(/my-av/);
        expect(wrapper.className).toMatch(/rounded-full/);
    });

    it(`forwards inline style onto the wrapper`, () => {
        const { container } = render(
            <Avatar displayName={`Bob`} style={{ marginLeft: 12 }} />
        );
        const wrapper = container.firstChild as HTMLElement;
        expect(wrapper.style.marginLeft).toBe(`12px`);
    });

    it(`uses a semantic border (border-2 border-border) instead of a currentColor outline`, () => {
        // Avatar must use the border-2 width utility so the border-border token
        // renders a visible border, rather than the dead outline-2 that compiled
        // to currentColor (finding i=117).
        const { container } = render(<Avatar displayName={`Test`} />);
        const wrapper = container.firstChild as HTMLElement;
        expect(wrapper.className).toMatch(/\bborder-2\b/);
        expect(wrapper.className).toMatch(/\bborder-border\b/);
        expect(wrapper.className).not.toMatch(/\boutline-2\b/);
    });

    it(`does not grow a hover outline (Avatar is presentational, not interactive)`, () => {
        // Regression: the Avatar used to add `hover:border-foreground`, which
        // gave the non-interactive circle a pointless hover outline. Wrapping a
        // consumer's Avatar in a real button owns its own hover affordance; the
        // Avatar itself must keep only its static border.
        const { container } = render(<Avatar displayName={`Test`} />);
        const wrapper = container.firstChild as HTMLElement;
        expect(wrapper.className).not.toMatch(/hover:border-foreground/);
        // No hover-driven border utility at all.
        expect(wrapper.className).not.toMatch(/hover:border-/);
    });

    it(`pairs its bg-background with an explicit text-foreground (no colour inheritance)`, () => {
        // The initial must not inherit the surrounding text colour: on an active
        // sidebar row the context colour is dark, which made the letter unreadable
        // on the avatar's own dark bg-background circle.
        const { container } = render(<Avatar displayName={`Test`} />);
        const wrapper = container.firstChild as HTMLElement;
        expect(wrapper.className).toMatch(/\bbg-background\b/);
        expect(wrapper.className).toMatch(/\btext-foreground\b/);
    });

    it(`renders an image (object-cover) when imageUrl is set instead of the initial`, () => {
        render(<Avatar displayName={`Alice`} imageUrl={`https://example.test/a.webp`} />);
        const img = screen.getByRole(`img`);
        expect(img).toHaveAttribute(`src`, `https://example.test/a.webp`);
        expect(img.className).toMatch(/object-cover/);
        // The initial must NOT render while the image is shown.
        expect(screen.queryByText(`A`)).toBeNull();
    });

    it(`uses displayName as the image alt text by default`, () => {
        render(<Avatar displayName={`Alice`} imageUrl={`https://example.test/a.webp`} />);
        expect(screen.getByAltText(`Alice`)).toBeInTheDocument();
    });

    it(`prefers an explicit alt over displayName`, () => {
        render(
            <Avatar
                displayName={`Alice`}
                alt={`Profile picture`}
                imageUrl={`https://example.test/a.webp`}
            />
        );
        expect(screen.getByAltText(`Profile picture`)).toBeInTheDocument();
    });

    it(`falls back to the initial when the image fails to load`, () => {
        render(<Avatar displayName={`Bob`} imageUrl={`https://example.test/broken.webp`} />);
        // Simulate a load error → component drops back to the initial.
        fireEvent.error(screen.getByRole(`img`));
        expect(screen.getByText(`B`)).toBeInTheDocument();
        expect(screen.queryByRole(`img`)).toBeNull();
    });

    it(`retries the image after a failure when imageUrl changes`, () => {
        const { rerender } = render(
            <Avatar displayName={`Bob`} imageUrl={`https://example.test/broken.webp`} />
        );
        fireEvent.error(screen.getByRole(`img`));
        expect(screen.queryByRole(`img`)).toBeNull();
        // A new source clears the failure and renders an image again.
        rerender(<Avatar displayName={`Bob`} imageUrl={`https://example.test/fresh.webp`} />);
        expect(screen.getByRole(`img`)).toHaveAttribute(`src`, `https://example.test/fresh.webp`);
    });

    it(`clips the image to the circle via overflow-hidden`, () => {
        const { container } = render(
            <Avatar displayName={`Bob`} imageUrl={`https://example.test/a.webp`} />
        );
        const wrapper = container.firstChild as HTMLElement;
        expect(wrapper.className).toMatch(/overflow-hidden/);
        expect(wrapper.className).toMatch(/rounded-full/);
    });
});
