import "@testing-library/jest-dom/vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MowsProvider, useMows } from "./MowsContext";
import type { Language, Translation } from "../languages";
import deDefault from "../languages/de/default";
import enDefault from "../languages/en-US/default";
import type { MowsTheme } from "../themes";

// React StrictMode (dev builds) mounts a class component, unmounts it and
// mounts it AGAIN on the SAME instance (cDM -> cWU -> cDM). The unmount guard
// that protects `setLanguage` / `setTheme` from resuming on a dead tree
// (REACT-2) used to be a boolean flipped in componentWillUnmount — and it
// stayed flipped through that second mount, so in every dev build the
// translation bundle never swapped and the choice was never persisted, while
// `<html lang>` (set synchronously before the await) claimed the switch had
// happened. These tests pin the StrictMode path; the unmountGuard suite next
// door pins the real-unmount path the guard exists for.

const PREFIX = `strict-mode-test`;

const enUs: Language = {
    code: `en-US`,
    originalName: `English (US)`,
    englishName: `English (US)`,
    emoji: `🇺🇸`,
    import: () => Promise.resolve({ default: enDefault as Translation })
};

const de: Language = {
    code: `de`,
    originalName: `Deutsch`,
    englishName: `German`,
    emoji: `🇩🇪`,
    import: () => Promise.resolve({ default: deDefault as Translation })
};

const plain: MowsTheme = { id: `plain`, name: `Plain` };
const loaded: MowsTheme = { id: `loaded`, name: `Loaded`, url: `/themes/loaded.css` };

const Probe = () => {
    const mows = useMows();
    return (
        <>
            <output data-testid={`title`}>{mows.t.languagePicker.title}</output>
            <output data-testid={`theme`}>{mows.currentTheme.id}</output>
            <button type={`button`} onClick={() => void mows.setLanguage(de)}>
                switch language
            </button>
            <button type={`button`} onClick={() => void mows.setTheme(loaded)}>
                switch theme
            </button>
        </>
    );
};

const persistedCore = (): { language?: string; theme?: string } =>
    JSON.parse(window.localStorage.getItem(`${PREFIX}_settings`) ?? `{}`)?.core ?? {};

describe(`MowsProvider under React StrictMode`, () => {
    beforeEach(() => {
        window.localStorage.clear();
        document.head.querySelectorAll(`link[rel="stylesheet"]`).forEach((l) => l.remove());
    });
    afterEach(() => window.localStorage.clear());

    it(`setLanguage swaps the translation bundle and persists after the double mount`, async () => {
        render(
            <StrictMode>
                <MowsProvider storagePrefix={PREFIX} languages={[enUs, de]} dnd={false}>
                    <Probe />
                </MowsProvider>
            </StrictMode>
        );

        await waitFor(() => expect(screen.getByTestId(`title`)).toHaveTextContent(`Language Selector`));
        await waitFor(() => expect(persistedCore().language).toBe(`en-US`));

        await userEvent.click(screen.getByText(`switch language`));

        await waitFor(() => expect(screen.getByTestId(`title`)).toHaveTextContent(`Sprachauswahl`));
        expect(document.documentElement.lang).toBe(`de`);
        expect(persistedCore().language).toBe(`de`);
    });

    // Pins the whole StrictMode theme path, not the guard in `setTheme` alone:
    // `setCore('theme')` runs before the await and the settings subscription
    // (`syncStateFromBlob`) re-derives `currentTheme` from the blob, so the
    // state would follow even if the post-await `setState` were dropped. The
    // language path has no such second writer — the test above is the one
    // that turns red on a boolean guard.
    it(`setTheme applies a stylesheet-backed theme after the double mount`, async () => {
        render(
            <StrictMode>
                <MowsProvider
                    storagePrefix={PREFIX}
                    languages={[enUs, de]}
                    themes={[plain, loaded]}
                    dnd={false}
                >
                    <Probe />
                </MowsProvider>
            </StrictMode>
        );

        await waitFor(() => expect(screen.getByTestId(`theme`)).toHaveTextContent(`plain`));

        await userEvent.click(screen.getByText(`switch theme`));

        // jsdom never fires `load` on a stylesheet link; play the browser.
        const link = await waitFor(() => {
            const found = document.head.querySelector<HTMLLinkElement>(
                `link[href="${loaded.url}"]`
            );
            expect(found).not.toBeNull();
            return found as HTMLLinkElement;
        });
        await act(async () => {
            link.dispatchEvent(new Event(`load`));
            await Promise.resolve();
        });

        await waitFor(() => expect(screen.getByTestId(`theme`)).toHaveTextContent(`loaded`));
        expect(document.documentElement.classList.contains(`theme-loaded`)).toBe(true);
        expect(persistedCore().theme).toBe(`loaded`);
    });

    it(`still hears another tab's settings write after the double mount`, async () => {
        render(
            <StrictMode>
                <MowsProvider storagePrefix={PREFIX} languages={[enUs, de]} dnd={false}>
                    <Probe />
                </MowsProvider>
            </StrictMode>
        );

        await waitFor(() => expect(screen.getByTestId(`title`)).toHaveTextContent(`Language Selector`));
        await waitFor(() => expect(persistedCore().language).toBe(`en-US`));

        // Another tab picks German: it writes the same key, and the browser
        // fires `storage` in THIS tab. StrictMode's unmount ran
        // `SettingsManager.destroy()` on this very instance, so a listener
        // attached only in the constructor would be gone by now.
        const settingsKey = `${PREFIX}_settings`;
        const blob = JSON.parse(window.localStorage.getItem(settingsKey) ?? `{}`);
        const next = JSON.stringify({ ...blob, core: { ...blob.core, language: `de` } });
        window.localStorage.setItem(settingsKey, next);
        await act(async () => {
            window.dispatchEvent(new StorageEvent(`storage`, { key: settingsKey, newValue: next }));
            await Promise.resolve();
        });

        await waitFor(() => expect(screen.getByTestId(`title`)).toHaveTextContent(`Sprachauswahl`));
        expect(document.documentElement.lang).toBe(`de`);
    });
});
