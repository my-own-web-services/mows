import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MowsProvider } from "./MowsContext";

/**
 * Controllable `matchMedia` fake: `matches` is mutable and registered
 * `change` listeners can be fired on demand, so we can simulate the OS
 * flipping between light and dark at runtime (jsdom's default mock stores
 * nothing and never fires).
 */
const installControllableMatchMedia = () => {
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const state = { matches: false };
    const mql = {
        get matches() {
            return state.matches;
        },
        media: `(prefers-color-scheme: dark)`,
        onchange: null,
        addEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => {
            listeners.add(cb);
        },
        removeEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => {
            listeners.delete(cb);
        },
        addListener: (cb: (event: MediaQueryListEvent) => void) => listeners.add(cb),
        removeListener: (cb: (event: MediaQueryListEvent) => void) => listeners.delete(cb),
        dispatchEvent: () => true
    };
    window.matchMedia = vi.fn(() => mql) as unknown as typeof window.matchMedia;
    return {
        listeners,
        setMatches: (value: boolean) => {
            state.matches = value;
        },
        fireChange: () => {
            act(() => {
                listeners.forEach((cb) => cb({ matches: state.matches } as MediaQueryListEvent));
            });
        }
    };
};

describe(`MowsProvider system theme reacts to OS colour-scheme changes`, () => {
    let originalMatchMedia: typeof window.matchMedia;

    beforeEach(() => {
        localStorage.clear();
        originalMatchMedia = window.matchMedia;
        document.documentElement.className = ``;
    });

    afterEach(() => {
        window.matchMedia = originalMatchMedia;
        localStorage.clear();
        document.documentElement.className = ``;
    });

    it(`re-applies the theme class when the OS switches while theme is 'system'`, () => {
        const mm = installControllableMatchMedia();
        // defaultThemeId defaults to "system".
        render(
            <MowsProvider storagePrefix={`systheme-flip`} dnd={false}>
                <div />
            </MowsProvider>
        );

        expect(document.documentElement.classList.contains(`theme-light`)).toBe(true);
        expect(document.documentElement.classList.contains(`theme-dark`)).toBe(false);

        // OS flips to dark.
        mm.setMatches(true);
        mm.fireChange();

        expect(document.documentElement.classList.contains(`theme-dark`)).toBe(true);
        expect(document.documentElement.classList.contains(`theme-light`)).toBe(false);
    });

    it(`removes the OS listener on unmount`, () => {
        const mm = installControllableMatchMedia();
        const { unmount } = render(
            <MowsProvider storagePrefix={`systheme-cleanup`} dnd={false}>
                <div />
            </MowsProvider>
        );
        expect(mm.listeners.size).toBe(1);
        unmount();
        expect(mm.listeners.size).toBe(0);
    });
});
