import { test, expect } from "@playwright/test";

// With site data blocked, Chromium throws `SecurityError: Access is denied for
// this document.` from the `localStorage` / `sessionStorage` getters; Firefox
// with `dom.storage.enabled = false` returns `null` instead. The docs app
// mounts `<MowsProvider>` like any consumer (and uses an `autoSaveId`
// `ResizablePanelGroup`), so it must still render, with no uncaught error and
// no console error, in both cases. The init script installs the blocking
// getters before any page script runs — the same simulation the consumer
// measurement that found the bug used.

for (const mode of [`throw`, `null`] as const) {
    test(`the app renders with blocked web storage (${mode})`, async ({ page }) => {
        await page.addInitScript((blockMode) => {
            for (const kind of [`localStorage`, `sessionStorage`]) {
                Object.defineProperty(window, kind, {
                    configurable: true,
                    get: () => {
                        if (blockMode === `null`) return null;
                        throw new DOMException(`Access is denied for this document.`, `SecurityError`);
                    }
                });
            }
        }, mode);

        const pageErrors: string[] = [];
        const consoleErrors: string[] = [];
        page.on(`pageerror`, (error) => pageErrors.push(error.message));
        page.on(`console`, (message) => {
            if (message.type() === `error`) consoleErrors.push(message.text());
        });

        await page.goto(`/`, { waitUntil: `load` });
        await expect(
            page.locator(`main, [role="main"], [data-testid="app-shell"]`).first()
        ).toBeVisible({ timeout: 30_000 });
        // The resizable sidebar layout saves after a 100 ms debounce; give it
        // time so a failing save would have been logged.
        await page.waitForTimeout(1_000);

        expect(pageErrors).toEqual([]);
        expect(consoleErrors).toEqual([]);
    });
}
