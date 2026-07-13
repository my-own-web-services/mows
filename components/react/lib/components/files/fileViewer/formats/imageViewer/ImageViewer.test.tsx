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
});
