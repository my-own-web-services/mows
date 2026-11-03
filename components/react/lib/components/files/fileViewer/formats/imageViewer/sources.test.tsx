import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ImageViewer from "./ImageViewer";

// Separate file for the v1.1 `sources` (picture) addition — keeps the main
// test file's structure untouched.
describe(`ImageViewer sources`, () => {
    it(`renders a picture wrapper with format-gated candidates`, () => {
        const { container, rerender } = render(
            <ImageViewer
                src={`/a-640.webp`}
                srcSet={`/a-640.webp 640w`}
                sizes={`100vw`}
                sources={[{ type: `image/avif`, srcSet: `/a-640.avif 640w` }]}
                alt={`a`}
            />
        );
        const picture = container.querySelector(`picture`)!;
        expect(picture).toBeTruthy();
        const source = picture.querySelector(`source`)!;
        expect(source.getAttribute(`type`)).toBe(`image/avif`);
        expect(source.getAttribute(`srcset`)).toBe(`/a-640.avif 640w`);
        // The shared sizes applies to the source AND the fallback img.
        expect(source.getAttribute(`sizes`)).toBe(`100vw`);
        expect(picture.querySelector(`img`)!.getAttribute(`sizes`)).toBe(`100vw`);

        // Updating sizes reaches both (dynamic-resolution zoom consumers).
        rerender(
            <ImageViewer
                src={`/a-640.webp`}
                srcSet={`/a-640.webp 640w`}
                sizes={`1280px`}
                sources={[{ type: `image/avif`, srcSet: `/a-640.avif 640w` }]}
                alt={`a`}
            />
        );
        expect(container.querySelector(`source`)!.getAttribute(`sizes`)).toBe(`1280px`);
        expect(container.querySelector(`img`)!.getAttribute(`sizes`)).toBe(`1280px`);

        // Without sources there is no picture element at all.
        rerender(<ImageViewer src={`/a-640.webp`} alt={`a`} />);
        expect(container.querySelector(`picture`)).toBeNull();
    });
});
