import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { loadThemeCSS } from "./themes";

const themeLinks = (): HTMLLinkElement[] =>
    Array.from(document.head.querySelectorAll<HTMLLinkElement>(`link[data-mows-theme]`));

/** Resolve the pending `loadThemeCSS` promise by firing the load event on the
 * `<link>` for `href` (jsdom does not fetch stylesheets, so onload never fires
 * on its own). */
const fireLoad = (href: string): void => {
    const link = themeLinks().find((l) => l.getAttribute(`data-mows-theme`) === href);
    link?.dispatchEvent(new Event(`load`));
};

describe(`loadThemeCSS`, () => {
    afterEach(() => {
        themeLinks().forEach((link) => link.remove());
    });

    it(`appends exactly one link per theme href`, async () => {
        const p = loadThemeCSS(`https://cdn.example/a.css`);
        fireLoad(`https://cdn.example/a.css`);
        await p;
        expect(themeLinks()).toHaveLength(1);
        expect(themeLinks()[0].href).toContain(`a.css`);
    });

    it(`removes the previous theme's link after the new one loads`, async () => {
        const p1 = loadThemeCSS(`https://cdn.example/a.css`);
        fireLoad(`https://cdn.example/a.css`);
        await p1;

        const p2 = loadThemeCSS(`https://cdn.example/b.css`);
        // While the new one is loading, both links coexist so there is no
        // unstyled flash — the old is pruned only after the new load resolves.
        expect(themeLinks()).toHaveLength(2);
        fireLoad(`https://cdn.example/b.css`);
        await p2;

        const links = themeLinks();
        expect(links).toHaveLength(1);
        expect(links[0].getAttribute(`data-mows-theme`)).toBe(`https://cdn.example/b.css`);
    });

    it(`resolves immediately and does not duplicate when the href is already loaded`, async () => {
        const p1 = loadThemeCSS(`https://cdn.example/a.css`);
        fireLoad(`https://cdn.example/a.css`);
        await p1;

        // No fireLoad needed — an already-present href resolves synchronously.
        await loadThemeCSS(`https://cdn.example/a.css`);
        expect(themeLinks()).toHaveLength(1);
    });

    it(`does not accumulate links when toggling between two themes repeatedly`, async () => {
        for (let i = 0; i < 4; i++) {
            const href = i % 2 === 0 ? `https://cdn.example/a.css` : `https://cdn.example/b.css`;
            const p = loadThemeCSS(href);
            fireLoad(href);
            await p;
        }
        expect(themeLinks()).toHaveLength(1);
    });

    it(`removes the failed link on error`, async () => {
        const p = loadThemeCSS(`https://cdn.example/broken.css`);
        const link = themeLinks().find(
            (l) => l.getAttribute(`data-mows-theme`) === `https://cdn.example/broken.css`
        );
        link?.dispatchEvent(new Event(`error`));
        await expect(p).rejects.toThrow(/Failed to load CSS/);
        expect(themeLinks()).toHaveLength(0);
    });
});
