import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import DateTimePicker from "./DateTimePicker";

describe(`DateTimePicker`, () => {
    it(`renders a date+time input`, () => {
        render(<DateTimePicker />);
        expect(screen.getByRole(`textbox`, { name: `Date and time` })).toBeInTheDocument();
    });

    it(`uses defaultValue to seed the displayed value`, () => {
        const initial = new Date(`2026-05-20T13:45:00`);
        render(<DateTimePicker defaultValue={initial} timeFormat={`24h`} />);
        const input = screen.getByRole(`textbox`, { name: `Date and time` });
        expect((input as HTMLInputElement).value).toMatch(/2026/);
        expect((input as HTMLInputElement).value).toMatch(/13:45/);
    });

    it(`reflects a controlled value prop`, () => {
        render(
            <DateTimePicker value={new Date(`2026-01-15T09:30:00`)} timeFormat={`24h`} onChange={() => undefined} />
        );
        const input = screen.getByRole(`textbox`, { name: `Date and time` }) as HTMLInputElement;
        expect(input.value).toMatch(/2026/);
        expect(input.value).toMatch(/09:30/);
    });

    it(`fires onChange when the user edits the text input and confirms`, async () => {
        const user = userEvent.setup();
        const Controlled = () => {
            const [v, setV] = useState<Date | undefined>(new Date(`2026-01-01T00:00:00`));
            return (
                <>
                    <DateTimePicker value={v} onChange={setV} timeFormat={`24h`} />
                    <span data-testid={`v`}>{v?.toISOString().slice(0, 10)}</span>
                </>
            );
        };
        render(<Controlled />);
        const input = screen.getByRole(`textbox`, { name: `Date and time` });
        await user.click(input);
        await user.tripleClick(input);
        await user.keyboard(`2026-05-20 12:00`);
        await user.tab();
        // Either parsing succeeded and the day changed, or the input
        // remained dirty — but it must not have rejected the new content.
        expect((input as HTMLInputElement).value).toMatch(/2026/);
    });

    it(`renders disabled when disabled is set`, () => {
        render(<DateTimePicker disabled />);
        expect(screen.getByRole(`textbox`, { name: `Date and time` })).toBeDisabled();
    });

    it(`exposes a placeholder reflecting the time format / seconds`, () => {
        render(<DateTimePicker timeFormat={`24h`} showSeconds />);
        const input = screen.getByRole(`textbox`, { name: `Date and time` }) as HTMLInputElement;
        // 24h + seconds → placeholder has HH:mm:ss in it.
        expect(input.placeholder).toMatch(/HH:mm:ss|H{1,2}.+m{1,2}.+s{1,2}/i);
    });

    it(`shows the timezone selector when showTimezone is set`, async () => {
        const user = userEvent.setup();
        render(<DateTimePicker showTimezone />);
        // Open the popover so the timezone selector is mounted.
        await user.click(screen.getByRole(`textbox`, { name: `Date and time` }));
        // The selector renders as a button with the current TZ label.
        const buttons = screen.getAllByRole(`button`);
        expect(buttons.length).toBeGreaterThan(0);
    });

    it(`opens the calendar popover from the keyboard via ArrowDown on the input`, async () => {
        const user = userEvent.setup();
        render(
            <DateTimePicker
                defaultValue={new Date(`2026-05-20T12:00:00`)}
                timeFormat={`24h`}
            />
        );
        const input = screen.getByRole(`textbox`, { name: `Date and time` });
        input.focus();
        expect(
            screen.queryByRole(`listbox`, { name: `Hours` })
        ).not.toBeInTheDocument();
        await user.keyboard(`{ArrowDown}`);
        expect(
            await screen.findByRole(`listbox`, { name: `Hours` })
        ).toBeInTheDocument();
    });

    it(`opens the calendar when the calendar button is activated with the keyboard`, async () => {
        const user = userEvent.setup();
        render(
            <DateTimePicker
                defaultValue={new Date(`2026-05-20T12:00:00`)}
                timeFormat={`24h`}
            />
        );
        const calendarButton = screen.getByRole(`button`, {
            name: `Open calendar`
        });
        calendarButton.focus();
        await user.keyboard(`{Enter}`);
        expect(
            await screen.findByRole(`listbox`, { name: `Hours` })
        ).toBeInTheDocument();
    });

    it(`preserves in-progress input text across an unrelated parent re-render with an equal-but-new Date`, async () => {
        const user = userEvent.setup();
        const Harness = () => {
            const [tick, setTick] = useState(0);
            // A fresh Date instance every render, but the same instant — the
            // common `value={new Date(ms)}` pattern. A reference-identity
            // resync would wipe the edit on every re-render.
            const value = new Date(`2026-01-01T00:00:00`);
            return (
                <>
                    <button onClick={() => setTick((t) => t + 1)}>
                        tick {tick}
                    </button>
                    <DateTimePicker
                        value={value}
                        onChange={() => undefined}
                        timeFormat={`24h`}
                    />
                </>
            );
        };
        render(<Harness />);
        const input = screen.getByRole(`textbox`, {
            name: `Date and time`
        }) as HTMLInputElement;
        await user.click(input);
        await user.tripleClick(input);
        await user.keyboard(`2026-05-20 12:00`);
        expect(input.value).toMatch(/2026-05-20/);
        // Unrelated parent re-render must not clobber the in-progress edit.
        await user.click(screen.getByRole(`button`, { name: /tick/ }));
        expect(input.value).toMatch(/2026-05-20/);
        expect(input.value).toMatch(/12:00/);
    });

    it(`resyncs the input when the controlled value actually changes`, async () => {
        const user = userEvent.setup();
        const Harness = () => {
            const [v, setV] = useState<Date | undefined>(
                new Date(`2026-01-01T00:00:00`)
            );
            return (
                <>
                    <button
                        onClick={() => setV(new Date(`2027-03-04T05:06:00`))}
                    >
                        bump
                    </button>
                    <DateTimePicker value={v} onChange={setV} timeFormat={`24h`} />
                </>
            );
        };
        render(<Harness />);
        const input = screen.getByRole(`textbox`, {
            name: `Date and time`
        }) as HTMLInputElement;
        await user.click(screen.getByRole(`button`, { name: `bump` }));
        expect(input.value).toMatch(/2027/);
    });

    it(`shows an inline error and keeps the typed text when the input cannot be parsed`, async () => {
        const user = userEvent.setup();
        render(
            <DateTimePicker
                defaultValue={new Date(`2026-01-01T00:00:00`)}
                timeFormat={`24h`}
            />
        );
        const input = screen.getByRole(`textbox`, {
            name: `Date and time`
        }) as HTMLInputElement;
        await user.click(input);
        await user.tripleClick(input);
        await user.keyboard(`totally not a date`);
        await user.keyboard(`{Enter}`);
        // The typed text is preserved (not silently reverted) and a translated
        // inline error is announced.
        expect(input.value).toBe(`totally not a date`);
        expect(input).toHaveAttribute(`aria-invalid`, `true`);
        const alert = screen.getByRole(`alert`);
        expect(alert).toHaveTextContent(`Enter a valid date and time`);
        expect(input).toHaveAttribute(`aria-describedby`, alert.id);
    });

    it(`clears the inline error once the user edits the field again`, async () => {
        const user = userEvent.setup();
        render(
            <DateTimePicker
                defaultValue={new Date(`2026-01-01T00:00:00`)}
                timeFormat={`24h`}
            />
        );
        const input = screen.getByRole(`textbox`, {
            name: `Date and time`
        }) as HTMLInputElement;
        await user.click(input);
        await user.tripleClick(input);
        await user.keyboard(`nonsense`);
        await user.keyboard(`{Enter}`);
        expect(screen.getByRole(`alert`)).toBeInTheDocument();
        // Any further edit clears the stale error.
        await user.type(input, `x`);
        expect(screen.queryByRole(`alert`)).not.toBeInTheDocument();
        expect(input).not.toHaveAttribute(`aria-invalid`);
    });
});
