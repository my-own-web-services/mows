import "@testing-library/jest-dom/vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useIsDarkTheme } from "./useIsDarkTheme";

const clearThemeClasses = () => {
    document.documentElement.classList.remove(`theme-dark`, `theme-light`);
};

describe(`useIsDarkTheme`, () => {
    afterEach(() => {
        clearThemeClasses();
    });

    it(`reports dark when the root carries the theme-dark class`, () => {
        document.documentElement.classList.add(`theme-dark`);
        const { result } = renderHook(() => useIsDarkTheme());
        expect(result.current).toBe(true);
    });

    it(`reports light when the root carries the theme-light class`, () => {
        document.documentElement.classList.add(`theme-light`);
        const { result } = renderHook(() => useIsDarkTheme());
        expect(result.current).toBe(false);
    });

    it(`follows the resolved MOWS theme even when the OS prefers a different scheme`, () => {
        // vitest.setup mocks matchMedia to `matches: false` (OS = light).
        // The explicit dark app theme must still win.
        document.documentElement.classList.add(`theme-dark`);
        const { result } = renderHook(() => useIsDarkTheme());
        expect(result.current).toBe(true);
    });

    it(`updates live when the root theme class is toggled after mount`, async () => {
        document.documentElement.classList.add(`theme-light`);
        const { result } = renderHook(() => useIsDarkTheme());
        expect(result.current).toBe(false);

        document.documentElement.classList.remove(`theme-light`);
        document.documentElement.classList.add(`theme-dark`);

        // The MutationObserver callback is delivered asynchronously, so the
        // state update lands on a later tick — wait for it to settle.
        await waitFor(() => expect(result.current).toBe(true));
    });
});
