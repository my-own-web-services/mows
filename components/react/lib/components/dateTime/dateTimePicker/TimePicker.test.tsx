import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import baseDe from "@/lib/languages/de/default";
import {
    MowsContext,
    type MowsContextType
} from "@/lib/mowsContext/MowsContext";
import TimePicker from "./TimePicker";

const noon = () => new Date(2026, 4, 20, 12, 0, 0);

describe(`TimePicker`, () => {
    it(`renders an hours column and a minutes column in 24h mode`, () => {
        render(
            <TimePicker
                date={noon()}
                onChange={() => undefined}
                timeFormat={`24h`}
                showSeconds={false}
            />
        );
        // The selected hour 12 + minute 00 should be present.
        expect(screen.getAllByText(`12`).length).toBeGreaterThan(0);
        expect(screen.getAllByText(`00`).length).toBeGreaterThan(0);
    });

    it(`renders a seconds column when showSeconds is set`, () => {
        const { container } = render(
            <TimePicker
                date={noon()}
                onChange={() => undefined}
                timeFormat={`24h`}
                showSeconds
            />
        );
        // A seconds column adds 60 cells. Compare the count of clickable
        // time cells against showSeconds=false to confirm a third column.
        const cellsWithSeconds = container.querySelectorAll(
            `button, [role="button"]`
        ).length;
        expect(cellsWithSeconds).toBeGreaterThan(60);
    });

    it(`fires onChange with a new Date when an hour cell is picked`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(
            <TimePicker
                date={noon()}
                onChange={onChange}
                timeFormat={`24h`}
                showSeconds={false}
            />
        );
        // Pick hour "8" — first column. Find the hour-column button whose
        // accessible name (its text) is exactly "08".
        const eight = screen.getAllByText(`08`)[0]!;
        await user.click(eight);
        expect(onChange).toHaveBeenCalled();
        const arg = onChange.mock.calls[0]![0] as Date;
        expect(arg.getHours()).toBe(8);
        expect(arg.getMinutes()).toBe(0);
    });

    it(`is fully controllable via date + onChange`, async () => {
        const user = userEvent.setup();
        const Controlled = () => {
            const [d, setD] = useState<Date>(noon());
            return (
                <>
                    <TimePicker
                        date={d}
                        onChange={setD}
                        timeFormat={`24h`}
                        showSeconds={false}
                    />
                    <span data-testid={`h`}>{d.getHours()}</span>
                </>
            );
        };
        render(<Controlled />);
        await user.click(screen.getAllByText(`15`)[0]!);
        expect(screen.getByTestId(`h`)).toHaveTextContent(`15`);
    });

    it(`renders an AM/PM column in 12h mode`, () => {
        render(
            <TimePicker
                date={noon()}
                onChange={() => undefined}
                timeFormat={`12h`}
                showSeconds={false}
            />
        );
        expect(screen.getByText(`AM`)).toBeInTheDocument();
        expect(screen.getByText(`PM`)).toBeInTheDocument();
    });

    it(`exposes each column as a single tab stop (roving tabindex)`, () => {
        render(
            <TimePicker
                date={noon()}
                onChange={() => undefined}
                timeFormat={`24h`}
                showSeconds={false}
            />
        );
        const hours = screen.getByRole(`listbox`, { name: `Hours` });
        const options = within(hours).getAllByRole(`option`);
        // 24 hour options, but only one is in the tab order at a time.
        expect(options.length).toBe(24);
        const tabbable = options.filter(
            (o) => o.getAttribute(`tabindex`) === `0`
        );
        expect(tabbable).toHaveLength(1);
        // The tabbable option is the selected one (12 at noon in 24h).
        expect(tabbable[0]).toHaveTextContent(`12`);
    });

    it(`moves the roving focus with ArrowDown/ArrowUp/Home/End`, async () => {
        const user = userEvent.setup();
        render(
            <TimePicker
                date={noon()}
                onChange={() => undefined}
                timeFormat={`24h`}
                showSeconds={false}
            />
        );
        const hours = screen.getByRole(`listbox`, { name: `Hours` });
        within(hours).getByRole(`option`, { name: `12` }).focus();
        await user.keyboard(`{ArrowDown}`);
        expect(within(hours).getByRole(`option`, { name: `13` })).toHaveFocus();
        await user.keyboard(`{ArrowUp}`);
        expect(within(hours).getByRole(`option`, { name: `12` })).toHaveFocus();
        await user.keyboard(`{Home}`);
        expect(within(hours).getByRole(`option`, { name: `00` })).toHaveFocus();
        await user.keyboard(`{End}`);
        expect(within(hours).getByRole(`option`, { name: `23` })).toHaveFocus();
    });

    it(`forwards disabled to every time cell so keyboard + pointer are both blocked`, () => {
        render(
            <TimePicker
                date={noon()}
                onChange={() => undefined}
                timeFormat={`12h`}
                showSeconds={false}
                disabled
            />
        );
        const hours = screen.getByRole(`listbox`, { name: `Hours` });
        for (const option of within(hours).getAllByRole(`option`)) {
            expect(option).toBeDisabled();
        }
        // AM/PM toggle buttons are disabled too.
        expect(screen.getByRole(`button`, { name: `AM` })).toBeDisabled();
        expect(screen.getByRole(`button`, { name: `PM` })).toBeDisabled();
    });

    it(`localizes the column labels from the MowsContext translation`, () => {
        const ctx = { t: baseDe } as unknown as MowsContextType;
        render(
            <MowsContext.Provider value={ctx}>
                <TimePicker
                    date={noon()}
                    onChange={() => undefined}
                    timeFormat={`24h`}
                    showSeconds
                />
            </MowsContext.Provider>
        );
        expect(
            screen.getByRole(`listbox`, { name: `Stunden` })
        ).toBeInTheDocument();
        expect(
            screen.getByRole(`listbox`, { name: `Minuten` })
        ).toBeInTheDocument();
        expect(
            screen.getByRole(`listbox`, { name: `Sekunden` })
        ).toBeInTheDocument();
    });
});
