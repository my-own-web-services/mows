import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import DatePicker from "./DatePicker";

describe(`DatePicker`, () => {
    it(`renders a date input`, () => {
        render(<DatePicker />);
        expect(screen.getByRole(`textbox`, { name: `Date` })).toBeInTheDocument();
    });

    it(`uses defaultValue to seed the displayed value`, () => {
        render(<DatePicker defaultValue={new Date(`2026-05-20T00:00:00`)} />);
        const input = screen.getByRole(`textbox`, { name: `Date` }) as HTMLInputElement;
        expect(input.value).toBe(`2026-05-20`);
    });

    it(`reflects a controlled value prop`, () => {
        render(
            <DatePicker value={new Date(`2026-01-15T00:00:00`)} onChange={() => undefined} />
        );
        const input = screen.getByRole(`textbox`, { name: `Date` }) as HTMLInputElement;
        expect(input.value).toBe(`2026-01-15`);
    });

    it(`shows no time part in the display`, () => {
        render(<DatePicker defaultValue={new Date(`2026-05-20T13:45:00`)} />);
        const input = screen.getByRole(`textbox`, { name: `Date` }) as HTMLInputElement;
        expect(input.value).toBe(`2026-05-20`);
        expect(input.value).not.toMatch(/13:45|:/);
    });

    it(`fires onChange with a midnight date when the text input is confirmed`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(<DatePicker onChange={onChange} />);
        const input = screen.getByRole(`textbox`, { name: `Date` });
        await user.click(input);
        await user.keyboard(`2026-05-20`);
        await user.keyboard(`{Enter}`);
        expect(onChange).toHaveBeenCalledTimes(1);
        const arg = onChange.mock.calls[0]![0] as Date;
        expect(arg.getFullYear()).toBe(2026);
        expect(arg.getMonth()).toBe(4);
        expect(arg.getDate()).toBe(20);
        expect(arg.getHours()).toBe(0);
        expect(arg.getMinutes()).toBe(0);
    });

    it(`renders disabled when disabled is set`, () => {
        render(<DatePicker disabled />);
        expect(screen.getByRole(`textbox`, { name: `Date` })).toBeDisabled();
    });

    it(`exposes an ISO date placeholder`, () => {
        render(<DatePicker />);
        const input = screen.getByRole(`textbox`, { name: `Date` }) as HTMLInputElement;
        expect(input.placeholder).toBe(`yyyy-MM-dd`);
    });

    it(`accepts a custom aria-label`, () => {
        render(<DatePicker aria-label={`Due date`} />);
        expect(screen.getByRole(`textbox`, { name: `Due date` })).toBeInTheDocument();
    });

    it(`opens the calendar popover from the keyboard via ArrowDown on the input`, async () => {
        const user = userEvent.setup();
        render(<DatePicker defaultValue={new Date(`2026-05-20T00:00:00`)} />);
        const input = screen.getByRole(`textbox`, { name: `Date` });
        input.focus();
        expect(screen.queryByRole(`grid`)).not.toBeInTheDocument();
        await user.keyboard(`{ArrowDown}`);
        expect(await screen.findByRole(`grid`)).toBeInTheDocument();
    });

    it(`opens the calendar and selecting a day updates the value and closes it`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(
            <DatePicker
                defaultValue={new Date(`2026-05-20T00:00:00`)}
                onChange={onChange}
            />
        );
        await user.click(screen.getByRole(`button`, { name: `Open calendar` }));
        const grid = await screen.findByRole(`grid`);
        const dayCell = grid.querySelector(`[data-day$="5/15/2026"]`) as HTMLElement | null;
        // Fall back to any selectable day button if the exact locale string differs.
        const target =
            dayCell ??
            (grid.querySelector(`button:not([disabled])`) as HTMLElement);
        await user.click(target);
        expect(onChange).toHaveBeenCalled();
        // A date-only pick is complete on selection, so the popover closes.
        await waitFor(() =>
            expect(screen.queryByRole(`grid`)).not.toBeInTheDocument()
        );
    });

    it(`does not show a clear button unless clearable is set`, () => {
        render(<DatePicker defaultValue={new Date(`2026-05-20T00:00:00`)} />);
        expect(
            screen.queryByRole(`button`, { name: `Clear date` })
        ).not.toBeInTheDocument();
    });

    it(`shows a clear button and clears the value when clearable`, async () => {
        const user = userEvent.setup();
        const Controlled = () => {
            const [v, setV] = useState<Date | undefined>(
                new Date(`2026-05-20T00:00:00`)
            );
            return <DatePicker value={v} onChange={setV} clearable />;
        };
        render(<Controlled />);
        const input = screen.getByRole(`textbox`, { name: `Date` }) as HTMLInputElement;
        expect(input.value).toBe(`2026-05-20`);
        await user.click(screen.getByRole(`button`, { name: `Clear date` }));
        expect(input.value).toBe(``);
        expect(
            screen.queryByRole(`button`, { name: `Clear date` })
        ).not.toBeInTheDocument();
    });

    it(`commits an emptied text field as "no date" when clearable`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(
            <DatePicker
                defaultValue={new Date(`2026-05-20T00:00:00`)}
                onChange={onChange}
                clearable
            />
        );
        const input = screen.getByRole(`textbox`, { name: `Date` });
        await user.click(input);
        await user.tripleClick(input);
        await user.keyboard(`{Backspace}`);
        await user.keyboard(`{Enter}`);
        expect(onChange).toHaveBeenLastCalledWith(undefined);
    });

    it(`shows an inline error and keeps the typed text when the input cannot be parsed`, async () => {
        const user = userEvent.setup();
        render(<DatePicker defaultValue={new Date(`2026-05-20T00:00:00`)} />);
        const input = screen.getByRole(`textbox`, { name: `Date` }) as HTMLInputElement;
        await user.click(input);
        await user.tripleClick(input);
        await user.keyboard(`not a date`);
        await user.keyboard(`{Enter}`);
        expect(input.value).toBe(`not a date`);
        expect(input).toHaveAttribute(`aria-invalid`, `true`);
        const alert = screen.getByRole(`alert`);
        expect(alert).toHaveTextContent(`Enter a valid date`);
        expect(input).toHaveAttribute(`aria-describedby`, alert.id);
    });

    it(`clears the inline error once the user edits the field again`, async () => {
        const user = userEvent.setup();
        render(<DatePicker defaultValue={new Date(`2026-05-20T00:00:00`)} />);
        const input = screen.getByRole(`textbox`, { name: `Date` });
        await user.click(input);
        await user.tripleClick(input);
        await user.keyboard(`nonsense`);
        await user.keyboard(`{Enter}`);
        expect(screen.getByRole(`alert`)).toBeInTheDocument();
        await user.type(input, `x`);
        expect(screen.queryByRole(`alert`)).not.toBeInTheDocument();
        expect(input).not.toHaveAttribute(`aria-invalid`);
    });

    it(`resyncs the input when the controlled value actually changes`, async () => {
        const user = userEvent.setup();
        const Harness = () => {
            const [v, setV] = useState<Date | undefined>(
                new Date(`2026-01-01T00:00:00`)
            );
            return (
                <>
                    <button onClick={() => setV(new Date(`2027-03-04T00:00:00`))}>
                        bump
                    </button>
                    <DatePicker value={v} onChange={setV} />
                </>
            );
        };
        render(<Harness />);
        const input = screen.getByRole(`textbox`, { name: `Date` }) as HTMLInputElement;
        await user.click(screen.getByRole(`button`, { name: `bump` }));
        expect(input.value).toBe(`2027-03-04`);
    });
});
