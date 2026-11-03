import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ImageViewer from "./ImageViewer";

describe(`ImageViewer`, () => {
    it(`renders eagerly by default`, () => {
        const { container } = render(<ImageViewer src={`/a.png`} alt={`a`} />);
        const img = container.querySelector(`img`)!;
        expect(img).toBeInTheDocument();
        expect(img.getAttribute(`loading`)).toBe(`eager`);
        expect(img.getAttribute(`decoding`)).toBeNull();
        expect(img.getAttribute(`fetchpriority`)).toBeNull();
    });

    it(`switches to lazy + async + low priority when embedded`, () => {
        const { container } = render(<ImageViewer src={`/a.png`} alt={`a`} embedded />);
        const img = container.querySelector(`img`)!;
        expect(img.getAttribute(`loading`)).toBe(`lazy`);
        expect(img.getAttribute(`decoding`)).toBe(`async`);
        expect(img.getAttribute(`fetchpriority`)).toBe(`low`);
    });

    it(`forwards width and height so layout reserves space`, () => {
        const { container } = render(
            <ImageViewer src={`/a.png`} alt={`a`} width={120} height={80} embedded />
        );
        const img = container.querySelector(`img`)!;
        expect(img.getAttribute(`width`)).toBe(`120`);
        expect(img.getAttribute(`height`)).toBe(`80`);
    });

    it(`shows a Skeleton while loading when intrinsic size is known`, () => {
        // Finding 269: with width/height provided the layout is predictable,
        // so a skeleton occupies the reserved box until the pixels arrive.
        const { container } = render(
            <ImageViewer src={`/a.png`} alt={`a`} width={120} height={80} embedded />
        );
        expect(container.querySelector(`.animate-pulse`)).not.toBeNull();
    });

    it(`shows no Skeleton when intrinsic size is unknown`, () => {
        const { container } = render(<ImageViewer src={`/a.png`} alt={`a`} />);
        expect(container.querySelector(`.animate-pulse`)).toBeNull();
    });

    it(`renders a text-based error state when the image fails to load`, () => {
        // Finding 269: a broken src previously left a blank region. It now
        // surfaces a translated, icon + text error state instead.
        const { container } = render(<ImageViewer src={`/missing.png`} alt={`a`} />);
        const img = container.querySelector(`img`)!;
        fireEvent.error(img);
        expect(container.querySelector(`img`)).toBeNull();
        expect(screen.getByText(`Image failed to load`)).toBeInTheDocument();
    });

    it(`clears the Skeleton once the image reports load`, () => {
        const { container } = render(
            <ImageViewer src={`/a.png`} alt={`a`} width={120} height={80} embedded />
        );
        expect(container.querySelector(`.animate-pulse`)).not.toBeNull();
        fireEvent.load(container.querySelector(`img`)!);
        expect(container.querySelector(`.animate-pulse`)).toBeNull();
    });

    it(`forwards srcSet and sizes verbatim onto the <img>`, () => {
        const { container } = render(
            <ImageViewer
                src={`/full.jpg`}
                srcSet={`/256.webp 256w, /640.webp 640w`}
                sizes={`(max-width: 640px) 100vw, 640px`}
                alt={`a`}
            />
        );
        const img = container.querySelector(`img`)!;
        expect(img.getAttribute(`srcset`)).toBe(`/256.webp 256w, /640.webp 640w`);
        expect(img.getAttribute(`sizes`)).toBe(`(max-width: 640px) 100vw, 640px`);
    });

    it(`shows the caller placeholder while loading and removes it on load`, () => {
        const { container } = render(
            <ImageViewer
                src={`/a.png`}
                alt={`a`}
                width={120}
                height={80}
                placeholder={<canvas data-testid={`thumbhash`} />}
            />
        );
        // The placeholder wins over the built-in Skeleton.
        expect(screen.getByTestId(`thumbhash`)).toBeInTheDocument();
        expect(container.querySelector(`.animate-pulse`)).toBeNull();
        fireEvent.load(container.querySelector(`img`)!);
        expect(screen.queryByTestId(`thumbhash`)).toBeNull();
    });

    it(`interactive: wheel zooms in, double-click toggles back to rest`, () => {
        const scales: number[] = [];
        const { container } = render(
            <ImageViewer
                src={`/a.png`}
                alt={`a`}
                interactive
                onScaleChange={(scale) => scales.push(scale)}
            />
        );
        const img = () => container.querySelector(`img`)! as HTMLElement;
        expect(img().style.transform).toContain(`scale(1)`);
        fireEvent.wheel(container.firstChild as Element, { deltaY: -100 });
        expect(img().style.transform).toContain(`scale(1.2)`);
        expect(scales).toContain(1.2);
        fireEvent.doubleClick(container.firstChild as Element);
        expect(img().style.transform).toContain(`scale(1)`);
    });

    it(`interactive: keyboard +/0 zooms and resets, container is focusable`, () => {
        const { container } = render(<ImageViewer src={`/a.png`} alt={`a`} interactive />);
        const root = container.firstChild as HTMLElement;
        expect(root.getAttribute(`tabindex`)).toBe(`0`);
        fireEvent.keyDown(root, { key: `+` });
        expect((container.querySelector(`img`) as HTMLElement).style.transform).toContain(
            `scale(1.5)`
        );
        fireEvent.keyDown(root, { key: `0` });
        expect((container.querySelector(`img`) as HTMLElement).style.transform).toContain(
            `scale(1)`
        );
    });

    it(`interactive: a src swap resets the viewport`, () => {
        const { container, rerender } = render(
            <ImageViewer src={`/a.png`} alt={`a`} interactive />
        );
        fireEvent.keyDown(container.firstChild as Element, { key: `+` });
        expect((container.querySelector(`img`) as HTMLElement).style.transform).toContain(
            `scale(1.5)`
        );
        rerender(<ImageViewer src={`/b.png`} alt={`a`} interactive />);
        expect((container.querySelector(`img`) as HTMLElement).style.transform).toContain(
            `scale(1)`
        );
    });

    it(`non-interactive images carry no transform and no tabindex`, () => {
        const { container } = render(<ImageViewer src={`/a.png`} alt={`a`} />);
        expect((container.querySelector(`img`) as HTMLElement).style.transform).toBe(``);
        expect((container.firstChild as HTMLElement).getAttribute(`tabindex`)).toBeNull();
    });
});
