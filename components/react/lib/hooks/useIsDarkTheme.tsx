import * as React from "react";

/**
 * Resolves whether the app is currently rendering in dark mode.
 *
 * The library's theming is class-driven: `MowsContext` toggles a
 * `theme-dark` / `theme-light` class on `document.documentElement` (and
 * resolves the `system` theme to one of those two) whenever the user
 * changes theme. That class — not `prefers-color-scheme` — is the single
 * source of truth for the *resolved* theme: a user can pick the dark theme
 * while their OS is set to light, and vice versa.
 *
 * This hook observes the root class list via a `MutationObserver` so
 * components stay in sync with in-app theme switches without polling.
 * When no explicit `theme-*` class is present (e.g. the component is
 * mounted outside `<MowsProvider>`), it falls back to the OS
 * `prefers-color-scheme` so standalone usage still gets a sensible value.
 */
export const useIsDarkTheme = (): boolean => {
    const resolveIsDark = React.useCallback((): boolean => {
        if (typeof document === `undefined`) return false;
        const root = document.documentElement;
        if (root.classList.contains(`theme-dark`)) return true;
        if (root.classList.contains(`theme-light`)) return false;
        // No explicit in-app theme class — fall back to the OS setting.
        return (
            typeof window !== `undefined` &&
            typeof window.matchMedia === `function` &&
            window.matchMedia(`(prefers-color-scheme: dark)`).matches
        );
    }, []);

    const [isDark, setIsDark] = React.useState<boolean>(resolveIsDark);

    React.useEffect(() => {
        if (typeof document === `undefined`) return;
        const root = document.documentElement;
        const update = () => setIsDark(resolveIsDark());
        // Re-sync immediately in case the class changed between the initial
        // render and the effect running.
        update();

        const observer = new MutationObserver(update);
        observer.observe(root, { attributes: true, attributeFilter: [`class`] });

        // Also react to OS-level changes when no explicit theme class is set.
        const media =
            typeof window !== `undefined` && typeof window.matchMedia === `function`
                ? window.matchMedia(`(prefers-color-scheme: dark)`)
                : null;
        media?.addEventListener(`change`, update);

        return () => {
            observer.disconnect();
            media?.removeEventListener(`change`, update);
        };
    }, [resolveIsDark]);

    return isDark;
};
