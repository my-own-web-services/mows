import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "./sheet";

// Sheet and Dialog are sibling overlays and must present the same scrim,
// data-slot hooks, and close-button styling (finding 153). Radix portals the
// content to document.body, so we query the whole document.
const renderOpenSheet = () =>
    render(
        <Sheet open>
            <SheetContent>
                <SheetTitle>Title</SheetTitle>
                <SheetDescription>Body</SheetDescription>
            </SheetContent>
        </Sheet>
    );

describe(`Sheet ↔ Dialog generation alignment`, () => {
    it(`dims with the DialogOverlay scrim opacity (bg-black/50, not the old bg-black/80)`, () => {
        renderOpenSheet();
        const overlay = document.querySelector(`[data-slot="sheet-overlay"]`);
        expect(overlay).not.toBeNull();
        expect(overlay!.className).toMatch(/bg-black\/50/);
        expect(overlay!.className).not.toMatch(/bg-black\/80/);
    });

    it(`stamps data-slot hooks on the content, title, and description`, () => {
        renderOpenSheet();
        expect(document.querySelector(`[data-slot="sheet-content"]`)).not.toBeNull();
        expect(document.querySelector(`[data-slot="sheet-title"]`)).not.toBeNull();
        expect(
            document.querySelector(`[data-slot="sheet-description"]`)
        ).not.toBeNull();
    });

    it(`styles the close button like DialogContent's (rounded-xs + ring-ring)`, () => {
        renderOpenSheet();
        const close = document.querySelector(`[data-slot="sheet-close"]`);
        expect(close).not.toBeNull();
        expect(close!.className).toMatch(/rounded-xs/);
        expect(close!.className).toMatch(/focus:ring-ring/);
    });
});
