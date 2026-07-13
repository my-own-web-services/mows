import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import baseDe from "@/lib/languages/de/default";
import {
    MowsContext,
    type MowsContextType
} from "@/lib/mowsContext/MowsContext";
import DateTimeRangePicker from "./DateTimeRangePicker";
import type { DateTimeRange } from "./useDateTimeRangePicker";

const initial: DateTimeRange = {
    from: new Date(2026, 4, 15, 9, 0, 0),
    to: new Date(2026, 4, 20, 17, 30, 0)
};

describe(`DateTimeRangePicker`, () => {
    it(`renders two text inputs: start and end`, () => {
        render(<DateTimeRangePicker defaultValue={initial} timeFormat={`24h`} />);
        expect(screen.getByRole(`textbox`, { name: `Start date and time` })).toBeInTheDocument();
        expect(screen.getByRole(`textbox`, { name: `End date and time` })).toBeInTheDocument();
    });

    it(`reflects defaultValue.from on the start input`, () => {
        render(<DateTimeRangePicker defaultValue={initial} timeFormat={`24h`} />);
        const start = screen.getByRole(`textbox`, { name: `Start date and time` }) as HTMLInputElement;
        expect(start.value).toMatch(/2026/);
        expect(start.value).toMatch(/09:00/);
    });

    it(`reflects defaultValue.to on the end input`, () => {
        render(<DateTimeRangePicker defaultValue={initial} timeFormat={`24h`} />);
        const end = screen.getByRole(`textbox`, { name: `End date and time` }) as HTMLInputElement;
        expect(end.value).toMatch(/2026/);
        expect(end.value).toMatch(/17:30/);
    });

    it(`is fully controllable via value + onChange`, () => {
        const Controlled = () => {
            const [v, setV] = useState<DateTimeRange>(initial);
            return (
                <>
                    <DateTimeRangePicker value={v} onChange={setV} timeFormat={`24h`} />
                    <span data-testid={`from`}>{v.from?.getDate()}</span>
                    <span data-testid={`to`}>{v.to?.getDate()}</span>
                </>
            );
        };
        render(<Controlled />);
        expect(screen.getByTestId(`from`)).toHaveTextContent(`15`);
        expect(screen.getByTestId(`to`)).toHaveTextContent(`20`);
    });

    it(`disables both inputs when disabled is set`, () => {
        render(<DateTimeRangePicker defaultValue={initial} disabled />);
        expect(screen.getByRole(`textbox`, { name: `Start date and time` })).toBeDisabled();
        expect(screen.getByRole(`textbox`, { name: `End date and time` })).toBeDisabled();
    });

    it(`preserves an in-progress start edit across an unrelated parent re-render with an equal-but-new range`, async () => {
        // `delay: null` types the 16-char sequence without waiting real
        // wall-clock time between keystrokes. With the default delay this test
        // spent most of its 5 s budget idling between keys, so under parallel
        // CPU load it intermittently timed out — the assertions are unchanged.
        const user = userEvent.setup({ delay: null });
        const Harness = () => {
            const [tick, setTick] = useState(0);
            // Fresh Date instances every render, same instants — a
            // reference-identity resync would wipe the edit each re-render.
            const value: DateTimeRange = {
                from: new Date(2026, 4, 15, 9, 0, 0),
                to: new Date(2026, 4, 20, 17, 30, 0)
            };
            return (
                <>
                    <button onClick={() => setTick((t) => t + 1)}>
                        tick {tick}
                    </button>
                    <DateTimeRangePicker
                        value={value}
                        onChange={() => undefined}
                        timeFormat={`24h`}
                    />
                </>
            );
        };
        render(<Harness />);
        const start = screen.getByRole(`textbox`, {
            name: `Start date and time`
        }) as HTMLInputElement;
        await user.click(start);
        await user.tripleClick(start);
        await user.keyboard(`2026-05-20 08:15`);
        expect(start.value).toMatch(/08:15/);
        await user.click(screen.getByRole(`button`, { name: /tick/ }));
        expect(start.value).toMatch(/08:15/);
    });

    it(`localizes the visible field labels and aria-labels from the MowsContext translation`, () => {
        const ctx = { t: baseDe } as unknown as MowsContextType;
        render(
            <MowsContext.Provider value={ctx}>
                <DateTimeRangePicker defaultValue={initial} timeFormat={`24h`} />
            </MowsContext.Provider>
        );
        expect(
            screen.getByRole(`textbox`, { name: `Startdatum und -uhrzeit` })
        ).toBeInTheDocument();
        expect(
            screen.getByRole(`textbox`, { name: `Enddatum und -uhrzeit` })
        ).toBeInTheDocument();
        expect(screen.getByText(`Ende`)).toBeInTheDocument();
    });

    it(`renders a count-inflected, localized duration summary`, () => {
        const ctx = { t: baseDe } as unknown as MowsContextType;
        // 15th → 20th = 5 nights, 6 days → German plural on both.
        render(
            <MowsContext.Provider value={ctx}>
                <DateTimeRangePicker
                    defaultValue={initial}
                    timeFormat={`24h`}
                    showDuration
                />
            </MowsContext.Provider>
        );
        expect(screen.getByText(`6 Tage, 5 Nächte`)).toBeInTheDocument();
    });

    it(`inflects the singular day/night forms for a same-day range`, () => {
        const ctx = { t: baseDe } as unknown as MowsContextType;
        const sameDay: DateTimeRange = {
            from: new Date(2026, 4, 15, 9, 0, 0),
            to: new Date(2026, 4, 15, 17, 0, 0)
        };
        // 0 nights, 1 day → "1 Tag, 0 Nächte" (dayOne singular, nightOther plural).
        render(
            <MowsContext.Provider value={ctx}>
                <DateTimeRangePicker
                    defaultValue={sameDay}
                    timeFormat={`24h`}
                    showDuration
                />
            </MowsContext.Provider>
        );
        expect(screen.getByText(`1 Tag, 0 Nächte`)).toBeInTheDocument();
    });

    it(`shows an inline error and keeps the typed end text when the end precedes the start`, async () => {
        const user = userEvent.setup();
        render(<DateTimeRangePicker defaultValue={initial} timeFormat={`24h`} />);
        const end = screen.getByRole(`textbox`, {
            name: `End date and time`
        }) as HTMLInputElement;
        await user.click(end);
        await user.tripleClick(end);
        // initial.from is 2026-05-15 — this end is five days earlier.
        await user.keyboard(`2026-05-10 08:00`);
        await user.keyboard(`{Enter}`);
        // The parseable-but-out-of-order date is kept (not discarded) and a
        // specific translated error is surfaced.
        expect(end.value).toMatch(/2026-05-10/);
        expect(end).toHaveAttribute(`aria-invalid`, `true`);
        expect(screen.getByRole(`alert`)).toHaveTextContent(
            `End must be on or after the start`
        );
    });

    it(`shows an inline error and keeps the typed text when the end is unparseable`, async () => {
        const user = userEvent.setup();
        render(<DateTimeRangePicker defaultValue={initial} timeFormat={`24h`} />);
        const end = screen.getByRole(`textbox`, {
            name: `End date and time`
        }) as HTMLInputElement;
        await user.click(end);
        await user.tripleClick(end);
        await user.keyboard(`garbage value`);
        await user.keyboard(`{Enter}`);
        expect(end.value).toBe(`garbage value`);
        expect(screen.getByRole(`alert`)).toHaveTextContent(
            `Enter a valid date and time`
        );
    });

    it(`clears the end error once the user edits the field again`, async () => {
        const user = userEvent.setup();
        render(<DateTimeRangePicker defaultValue={initial} timeFormat={`24h`} />);
        const end = screen.getByRole(`textbox`, {
            name: `End date and time`
        }) as HTMLInputElement;
        await user.click(end);
        await user.tripleClick(end);
        await user.keyboard(`2026-05-10 08:00`);
        await user.keyboard(`{Enter}`);
        expect(screen.getByRole(`alert`)).toBeInTheDocument();
        await user.type(end, `!`);
        expect(screen.queryByRole(`alert`)).not.toBeInTheDocument();
    });
});
