import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

const renderTooltip = (contentClassName?: string) =>
    render(
        <TooltipProvider>
            <Tooltip open>
                <TooltipTrigger>hover me</TooltipTrigger>
                <TooltipContent className={contentClassName}>tip body</TooltipContent>
            </Tooltip>
        </TooltipProvider>
    );

// Radix renders the content in a portal; `open` forces it visible without a
// pointer/focus interaction so we can inspect its computed classes.
const contentEl = (): HTMLElement => {
    // getAllByText: Radix mirrors the label into an aria-live announcer node,
    // so the visible content is the element that actually carries the styling.
    const nodes = screen.getAllByText(`tip body`);
    const styled = nodes.find((n) => n.className.includes(`bg-popover`));
    if (!styled) throw new Error(`no styled tooltip content found`);
    return styled;
};

describe(`Tooltip`, () => {
    it(`renders its content when open and portals it to the document body`, () => {
        const { container } = renderTooltip();
        const body = contentEl();
        expect(body).toBeInTheDocument();
        // Portaled out of the trigger's subtree.
        expect(container.contains(body)).toBe(false);
        expect(document.body.contains(body)).toBe(true);
    });

    it(`uses neutral popover tokens, NOT the primary fill (readable over any surface)`, () => {
        // Regression guard for the orange-on-orange tooltip: over a primary-
        // coloured surface (e.g. a chat's own-message bubble) a `bg-primary`
        // tooltip was indistinguishable from the bubble. The tooltip must use
        // the neutral popover tokens (border + shadow), matching Popover /
        // DropdownMenu, so it stays readable on BOTH bubble colours / themes.
        renderTooltip();
        const body = contentEl();
        expect(body.className).toContain(`bg-popover`);
        expect(body.className).toContain(`text-popover-foreground`);
        expect(body.className).toContain(`border`);
        expect(body.className).toContain(`shadow-md`);
        // The primary fill/foreground must be gone.
        expect(body.className).not.toContain(`bg-primary`);
        expect(body.className).not.toContain(`text-primary-foreground`);
    });

    it(`carries the popover data-slot so glass-theme surfaces pick it up`, () => {
        renderTooltip();
        expect(contentEl()).toHaveAttribute(`data-slot`, `tooltip-content`);
    });

    it(`merges a caller className over the defaults`, () => {
        renderTooltip(`w-64`);
        const body = contentEl();
        expect(body.className).toContain(`w-64`);
        // Base tokens survive the merge.
        expect(body.className).toContain(`bg-popover`);
    });
});
