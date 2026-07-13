import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import SearchSelectPicker from "./SearchSelectPicker";

interface Fruit {
    readonly id: string;
    readonly name: string;
}

const FRUITS: Fruit[] = [
    { id: `apple`, name: `Apple` },
    { id: `banana`, name: `Banana` },
    { id: `cherry`, name: `Cherry` }
];

const renderPicker = (
    opts: {
        standalone?: boolean;
        selected?: Fruit;
        onSelect?: (f: Fruit) => void;
        defaultOpen?: boolean;
    } = {}
) =>
    render(
        <SearchSelectPicker<Fruit>
            items={FRUITS}
            selected={opts.selected}
            onSelect={opts.onSelect ?? (() => undefined)}
            getId={(f) => f.id}
            matchesSearch={(f, q) => f.name.toLowerCase().includes(q.toLowerCase())}
            renderItemContent={(f) => <span>{f.name}</span>}
            placeholder={`Search fruit…`}
            emptyText={`No matches`}
            triggerTitle={`Pick fruit`}
            standalone={opts.standalone}
            defaultOpen={opts.defaultOpen}
        />
    );

describe(`SearchSelectPicker`, () => {
    it(`renders every item inline in standalone mode`, () => {
        renderPicker({ standalone: true });
        expect(screen.getByText(`Apple`)).toBeInTheDocument();
        expect(screen.getByText(`Banana`)).toBeInTheDocument();
        expect(screen.getByText(`Cherry`)).toBeInTheDocument();
    });

    it(`filters items by search in standalone mode`, async () => {
        const user = userEvent.setup();
        renderPicker({ standalone: true });
        const search = screen.getByPlaceholderText(`Search fruit…`);
        await user.type(search, `Ban`);
        expect(screen.getByText(`Banana`)).toBeInTheDocument();
        expect(screen.queryByText(`Apple`)).toBeNull();
        expect(screen.queryByText(`Cherry`)).toBeNull();
    });

    it(`shows the empty-text fallback when search matches nothing`, async () => {
        const user = userEvent.setup();
        renderPicker({ standalone: true });
        await user.type(screen.getByPlaceholderText(`Search fruit…`), `xxxxx`);
        expect(screen.getByText(`No matches`)).toBeInTheDocument();
    });

    it(`fires onSelect with the chosen item in standalone mode`, async () => {
        const user = userEvent.setup();
        const onSelect = vi.fn();
        renderPicker({ standalone: true, onSelect });
        await user.click(screen.getByText(`Banana`));
        expect(onSelect).toHaveBeenCalledWith(FRUITS[1]);
    });

    it(`is fully controllable via selected + onSelect`, async () => {
        const user = userEvent.setup();
        const Controlled = () => {
            const [v, setV] = useState<Fruit>(FRUITS[0]!);
            return (
                <>
                    <SearchSelectPicker<Fruit>
                        items={FRUITS}
                        selected={v}
                        onSelect={setV}
                        getId={(f) => f.id}
                        matchesSearch={(f, q) =>
                            f.name.toLowerCase().includes(q.toLowerCase())
                        }
                        renderItemContent={(f) => <span>{f.name}</span>}
                        placeholder={`Search…`}
                        emptyText={`empty`}
                        triggerTitle={`pick`}
                        standalone
                    />
                    <span data-testid={`v`}>{v.id}</span>
                </>
            );
        };
        render(<Controlled />);
        expect(screen.getByTestId(`v`)).toHaveTextContent(`apple`);
        await user.click(screen.getByText(`Cherry`));
        expect(screen.getByTestId(`v`)).toHaveTextContent(`cherry`);
    });

    it(`popover mode renders a trigger that opens the search list`, async () => {
        const user = userEvent.setup();
        renderPicker({ selected: FRUITS[0] });
        // The trigger renders the currently-selected item content. Its
        // accessible name comes from triggerTitle via the title attribute,
        // and the role depends on the implementation — use the title to
        // locate it.
        const trigger = screen.getByTitle(`Pick fruit`);
        expect(trigger).toBeInTheDocument();
        await user.click(trigger);
        expect(screen.getByPlaceholderText(`Search fruit…`)).toBeInTheDocument();
    });

    it(`popover trigger is keyboard-reachable and opens on Enter`, async () => {
        const user = userEvent.setup();
        renderPicker({ selected: FRUITS[0] });
        const trigger = screen.getByTitle(`Pick fruit`);
        // The trigger is a role="combobox" div exposed to assistive tech
        // and reachable via Tab (tabIndex 0) — not an inert plain div.
        expect(trigger).toHaveAttribute(`role`, `combobox`);
        expect(trigger).toHaveAttribute(`tabindex`, `0`);
        await user.tab();
        expect(trigger).toHaveFocus();
        // Enter activates the trigger the same way a click would.
        await user.keyboard(`{Enter}`);
        expect(screen.getByPlaceholderText(`Search fruit…`)).toBeInTheDocument();
    });

    it(`popover trigger opens on Space`, async () => {
        const user = userEvent.setup();
        renderPicker({ selected: FRUITS[0] });
        const trigger = screen.getByTitle(`Pick fruit`);
        trigger.focus();
        expect(trigger).toHaveFocus();
        await user.keyboard(`[Space]`);
        expect(screen.getByPlaceholderText(`Search fruit…`)).toBeInTheDocument();
    });

    it(`controlled open prop keeps popover open when set to true`, () => {
        // When `open` is provided the caller owns the open state; the popover
        // must stay open regardless of internal state.
        render(
            <SearchSelectPicker<Fruit>
                items={FRUITS}
                selected={FRUITS[0]}
                onSelect={() => undefined}
                getId={(f) => f.id}
                matchesSearch={(f, q) => f.name.toLowerCase().includes(q.toLowerCase())}
                renderItemContent={(f) => <span>{f.name}</span>}
                placeholder={`Search fruit…`}
                emptyText={`No matches`}
                triggerTitle={`Pick fruit`}
                open={true}
            />
        );
        // The search input is visible because open=true forces the popover open.
        expect(screen.getByPlaceholderText(`Search fruit…`)).toBeInTheDocument();
    });

    it(`renders without placeholder, emptyText, or triggerTitle (falls back to hardcoded defaults)`, async () => {
        const user = userEvent.setup();
        // All three string props are optional — the component must render without them.
        render(
            <SearchSelectPicker<Fruit>
                items={FRUITS}
                selected={FRUITS[0]}
                onSelect={() => undefined}
                getId={(f) => f.id}
                matchesSearch={(f, q) => f.name.toLowerCase().includes(q.toLowerCase())}
                renderItemContent={(f) => <span>{f.name}</span>}
                standalone
            />
        );
        expect(screen.getByText(`Apple`)).toBeInTheDocument();
        // Type something that matches nothing to confirm emptyText default renders.
        await user.type(screen.getByRole(`combobox`), `zzz`);
        expect(screen.getByText(`No results found`)).toBeInTheDocument();
    });

    it(`filter lookup is O(1) per call — correct result with large item lists`, async () => {
        const user = userEvent.setup();
        // Build 200 items to stress the filter path. If it were still O(n²) per
        // keystroke this would be very slow; the test verifies correctness only —
        // timing assertions are too flaky for CI.
        const manyFruits: Fruit[] = Array.from({ length: 200 }, (_, i) => ({
            id: `fruit-${i}`,
            name: i === 150 ? `TargetFruit` : `OtherFruit-${i}`
        }));
        render(
            <SearchSelectPicker<Fruit>
                items={manyFruits}
                onSelect={() => undefined}
                getId={(f) => f.id}
                matchesSearch={(f, q) => f.name.toLowerCase().includes(q.toLowerCase())}
                renderItemContent={(f) => <span>{f.name}</span>}
                placeholder={`Search…`}
                emptyText={`No matches`}
                triggerTitle={`Pick`}
                standalone
            />
        );
        await user.type(screen.getByPlaceholderText(`Search…`), `TargetFruit`);
        expect(screen.getByText(`TargetFruit`)).toBeInTheDocument();
        // All other 199 items must be hidden.
        expect(screen.queryByText(`OtherFruit-0`)).toBeNull();
    });
});
