import "@testing-library/jest-dom/vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MowsProvider, useMows } from "./MowsContext";
import type { Language, Translation } from "../languages";
import enDefault from "../languages/en-US/default";

// REACT-2: `setLanguage` / `setTheme` resume with a `setState` (and, for
// language, a `settingsManager.setCore`) AFTER an `await`. If the provider
// unmounts while that import / CSS load is in flight, the resolution must be
// dropped — otherwise it sets state on a dead tree and persists a value the
// user never sees applied.

const PREFIX = `react2-unmount-test`;

const Probe = ({ target }: { target: Language }) => {
    const mows = useMows();
    return (
        <button type={`button`} onClick={() => void mows.setLanguage(target)}>
            switch
        </button>
    );
};

describe(`MowsProvider — unmount guard (REACT-2)`, () => {
    beforeEach(() => window.localStorage.clear());
    afterEach(() => window.localStorage.clear());

    it(`drops a language import that resolves after the provider unmounts`, async () => {
        // English resolves immediately so the mount-time `setLanguage` settles a
        // known baseline. German's import is a promise we resolve by hand, so we
        // can unmount the provider while it is still pending.
        const enUs: Language = {
            code: `en-US`,
            originalName: `English (US)`,
            englishName: `English (US)`,
            emoji: `🇺🇸`,
            import: () => Promise.resolve({ default: enDefault as Translation })
        };
        let resolveDe!: (m: { default: Translation }) => void;
        const deImport = new Promise<{ default: Translation }>((res) => {
            resolveDe = res;
        });
        const deferredDe: Language = {
            code: `de`,
            originalName: `Deutsch`,
            englishName: `German`,
            emoji: `🇩🇪`,
            import: () => deImport
        };

        const { unmount } = render(
            <MowsProvider storagePrefix={PREFIX} languages={[enUs, deferredDe]} dnd={false}>
                <Probe target={deferredDe} />
            </MowsProvider>
        );

        const settingsKey = `${PREFIX}_settings`;
        const persistedLanguage = (): string | undefined =>
            JSON.parse(window.localStorage.getItem(settingsKey) ?? `{}`)?.core?.language;

        // Baseline: the mount-time setLanguage('en-US') persisted en-US.
        await waitFor(() => expect(persistedLanguage()).toBe(`en-US`));

        // Kick off the switch to German — its import is still pending — then
        // unmount before it can resolve.
        await userEvent.click(screen.getByText(`switch`));
        unmount();

        // Resolving the import now must NOT persist `de`: the guard short-circuits
        // before both `setCore` and `setState`.
        await act(async () => {
            resolveDe({ default: enDefault as Translation });
            await Promise.resolve();
        });

        expect(persistedLanguage()).toBe(`en-US`);
    });
});
