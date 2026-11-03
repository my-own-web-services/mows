import { render, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MowsProvider } from "../../../lib/mowsContext/MowsContext";
import PrimaryMenu from "./PrimaryMenu";

// v1.1 addition: apps hide built-in sections that do not apply to them
// (a photo gallery has no code editor → no code-theme entry).
describe(`PrimaryMenu hiddenSections`, () => {
    it(`omits the named sections including their labels`, async () => {
        render(
            <MowsProvider storagePrefix={`test-pm-hidden`} dnd={false}>
                <PrimaryMenu
                    defaultOpen
                    hiddenSections={[`codeTheme`, `devTools`, `keyboardShortcuts`, `settings`]}
                />
            </MowsProvider>
        );
        // Language + theme remain.
        expect(await screen.findByText(/language/i)).toBeTruthy();
        expect(screen.getByText(/theme/i)).toBeTruthy();
        // The hidden sections are gone entirely.
        expect(screen.queryByText(/code theme/i)).toBeNull();
        expect(screen.queryByText(/developer tools/i)).toBeNull();
        expect(screen.queryByText(/keyboard shortcuts/i)).toBeNull();
        expect(screen.queryByText(/^settings$/i)).toBeNull();
    });

    it(`renders every section by default`, async () => {
        render(
            <MowsProvider storagePrefix={`test-pm-all`} dnd={false}>
                <PrimaryMenu defaultOpen />
            </MowsProvider>
        );
        expect(await screen.findByText(/developer tools/i)).toBeTruthy();
        expect(screen.getByText(/keyboard shortcuts/i)).toBeTruthy();
        fireEvent.keyDown(document.body, { key: `Escape` });
    });
});
