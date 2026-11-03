import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";

const renderTabs = (defaultValue = `one`) =>
    render(
        <Tabs defaultValue={defaultValue}>
            <TabsList>
                <TabsTrigger value={`one`}>One</TabsTrigger>
                <TabsTrigger value={`two`}>Two</TabsTrigger>
                <TabsTrigger value={`three`} disabled>
                    Three
                </TabsTrigger>
            </TabsList>
            <TabsContent value={`one`}>Panel one</TabsContent>
            <TabsContent value={`two`}>Panel two</TabsContent>
            <TabsContent value={`three`}>Panel three</TabsContent>
        </Tabs>
    );

describe(`Tabs`, () => {
    it(`shows the default tab content`, () => {
        renderTabs();
        expect(screen.getByText(`Panel one`)).toBeInTheDocument();
        expect(screen.queryByText(`Panel two`)).not.toBeInTheDocument();
    });

    it(`switches content when a trigger is clicked`, async () => {
        const user = userEvent.setup();
        renderTabs();
        await user.click(screen.getByRole(`tab`, { name: `Two` }));
        expect(screen.getByText(`Panel two`)).toBeInTheDocument();
        expect(screen.queryByText(`Panel one`)).not.toBeInTheDocument();
    });

    it(`marks the active trigger via data-state`, async () => {
        const user = userEvent.setup();
        renderTabs();
        const triggerOne = screen.getByRole(`tab`, { name: `One` });
        const triggerTwo = screen.getByRole(`tab`, { name: `Two` });
        expect(triggerOne).toHaveAttribute(`data-state`, `active`);
        expect(triggerTwo).toHaveAttribute(`data-state`, `inactive`);

        await user.click(triggerTwo);

        expect(triggerOne).toHaveAttribute(`data-state`, `inactive`);
        expect(triggerTwo).toHaveAttribute(`data-state`, `active`);
    });

    it(`does not activate a disabled trigger`, async () => {
        const user = userEvent.setup();
        renderTabs();
        const disabled = screen.getByRole(`tab`, { name: `Three` });
        expect(disabled).toBeDisabled();
        await user.click(disabled);
        expect(screen.queryByText(`Panel three`)).not.toBeInTheDocument();
    });

    it(`honours a controlled value`, () => {
        const { rerender } = render(
            <Tabs value={`one`} onValueChange={() => undefined}>
                <TabsList>
                    <TabsTrigger value={`one`}>One</TabsTrigger>
                    <TabsTrigger value={`two`}>Two</TabsTrigger>
                </TabsList>
                <TabsContent value={`one`}>Panel one</TabsContent>
                <TabsContent value={`two`}>Panel two</TabsContent>
            </Tabs>
        );
        expect(screen.getByText(`Panel one`)).toBeInTheDocument();

        rerender(
            <Tabs value={`two`} onValueChange={() => undefined}>
                <TabsList>
                    <TabsTrigger value={`one`}>One</TabsTrigger>
                    <TabsTrigger value={`two`}>Two</TabsTrigger>
                </TabsList>
                <TabsContent value={`one`}>Panel one</TabsContent>
                <TabsContent value={`two`}>Panel two</TabsContent>
            </Tabs>
        );

        expect(screen.getByText(`Panel two`)).toBeInTheDocument();
    });

    // The default (pill/segmented) look must stay untouched so existing consumers
    // do not shift: the list keeps its `bg-muted` container and the active trigger
    // is a raised `bg-background` pill.
    it(`keeps the default variant's segmented styling`, () => {
        renderTabs();
        const list = screen.getByRole(`tablist`);
        expect(list.className).toContain(`bg-muted`);
        expect(list.className).toContain(`rounded-lg`);
        const active = screen.getByRole(`tab`, { name: `One` });
        expect(active.className).toContain(`data-[state=active]:bg-background`);
        expect(active.className).toContain(`data-[state=active]:shadow`);
        // The default variant carries no muted/flat text classes.
        expect(active.className).not.toContain(`text-muted-foreground`);
    });
});

// Opt-in quiet flat style: transparent list (no pill container), and the active
// tab is marked by brighter text ONLY — deliberately no coloured accent bar / no
// underline. Any hairline separator is owned by the surrounding layout, not the
// list. Keyboard nav / Radix roles stay the same as the default variant.
describe(`Tabs – flat variant`, () => {
    const renderFlat = (defaultValue = `one`) =>
        render(
            <Tabs defaultValue={defaultValue}>
                <TabsList variant={`flat`}>
                    <TabsTrigger value={`one`}>One</TabsTrigger>
                    <TabsTrigger value={`two`}>Two</TabsTrigger>
                </TabsList>
                <TabsContent value={`one`}>Panel one</TabsContent>
                <TabsContent value={`two`}>Panel two</TabsContent>
            </Tabs>
        );

    it(`drops the pill container box and draws no separator of its own`, () => {
        renderFlat();
        const list = screen.getByRole(`tablist`);
        // No segmented container: neither the muted background nor the rounding.
        expect(list.className).not.toContain(`bg-muted`);
        expect(list.className).not.toContain(`rounded-lg`);
        // The flat list owns no border — a continuous hairline is the layout's job.
        expect(list.className).not.toContain(`border-b`);
    });

    it(`marks the active trigger by text brightness only — no accent bar`, () => {
        renderFlat();
        const active = screen.getByRole(`tab`, { name: `One` });
        // Triggers inherit the list variant via context — no per-trigger prop.
        expect(active.className).toContain(`data-[state=active]:text-foreground`);
        expect(active.className).toContain(`text-muted-foreground`);
        // No coloured underline / accent bar of any kind.
        expect(active.className).not.toContain(`border-b-2`);
        expect(active.className).not.toContain(`data-[state=active]:border-primary`);
        // Not the pill look either.
        expect(active.className).not.toContain(`data-[state=active]:bg-background`);
        expect(active.className).not.toContain(`data-[state=active]:shadow`);
    });

    it(`keeps Radix keyboard navigation intact in the flat variant`, async () => {
        const user = userEvent.setup();
        renderFlat();
        const triggerOne = screen.getByRole(`tab`, { name: `One` });
        const triggerTwo = screen.getByRole(`tab`, { name: `Two` });
        triggerOne.focus();
        await user.keyboard(`{ArrowRight}`);
        expect(triggerTwo).toHaveFocus();
        expect(triggerTwo).toHaveAttribute(`data-state`, `active`);
        expect(triggerOne).toHaveAttribute(`data-state`, `inactive`);
    });
});
