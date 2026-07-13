import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveScrollBehavior } from "./utils";

describe(`resolveScrollBehavior`, () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const mockMatchMedia = (reduce: boolean) => {
        vi.spyOn(window, `matchMedia`).mockImplementation(
            (query: string) =>
                ({
                    matches: query.includes(`prefers-reduced-motion`) && reduce,
                    media: query,
                    onchange: null,
                    addEventListener: () => undefined,
                    removeEventListener: () => undefined,
                    addListener: () => undefined,
                    removeListener: () => undefined,
                    dispatchEvent: () => false
                }) as MediaQueryList
        );
    };

    it(`returns the preferred behaviour when reduced motion is not requested`, () => {
        mockMatchMedia(false);
        expect(resolveScrollBehavior()).toBe(`smooth`);
        expect(resolveScrollBehavior(`instant`)).toBe(`instant`);
    });

    it(`downgrades to "auto" when the user prefers reduced motion`, () => {
        mockMatchMedia(true);
        expect(resolveScrollBehavior()).toBe(`auto`);
        expect(resolveScrollBehavior(`smooth`)).toBe(`auto`);
    });

    it(`falls back to the preferred behaviour when matchMedia is unavailable`, () => {
        // Simulate an environment without matchMedia (SSR / very old jsdom).
        const original = window.matchMedia;
        // @ts-expect-error — intentionally clobber for the test.
        window.matchMedia = undefined;
        try {
            expect(resolveScrollBehavior(`smooth`)).toBe(`smooth`);
        } finally {
            window.matchMedia = original;
        }
    });
});
