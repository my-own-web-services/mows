import "@testing-library/jest-dom/vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { de as deLocale } from "react-day-picker/locale";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Calendar } from "./calendar";

const NOV_2026 = new Date(2026, 10, 15);
const DEC_2026 = new Date(2026, 11, 15);

describe(`Calendar`, () => {
    it(`renders a grid of day cells for the visible month`, () => {
        render(<Calendar month={NOV_2026} />);
        // react-day-picker uses role="gridcell" for each day in the grid.
        const cells = screen.getAllByRole(`gridcell`);
        expect(cells.length).toBeGreaterThan(20);
    });

    it(`marks the selected day on the cell or button via data-selected* attributes`, () => {
        const sel = new Date(2026, 10, 7);
        render(<Calendar month={NOV_2026} mode={`single`} selected={sel} />);
        const day = screen.getByRole(`button`, { name: /Saturday, November 7/i });
        // react-day-picker exposes selection via attributes on either the
        // day button or the wrapping gridcell. Look for any indication of
        // selection: data-selected, data-selected-single, or aria-selected.
        const cell = day.closest(`[role="gridcell"]`);
        const buttonSelected = day.getAttribute(`data-selected`) === `true` ||
            day.getAttribute(`data-selected-single`) === `true` ||
            day.getAttribute(`aria-selected`) === `true`;
        const cellSelected = cell?.getAttribute(`aria-selected`) === `true` ||
            cell?.getAttribute(`data-selected`) === `true`;
        expect(buttonSelected || cellSelected).toBe(true);
    });

    it(`fires onSelect when the user picks a day in single mode`, async () => {
        const user = userEvent.setup();
        const onSelect = vi.fn();
        render(
            <Calendar month={NOV_2026} mode={`single`} onSelect={onSelect} />
        );
        await user.click(screen.getByRole(`button`, { name: /Tuesday, November 10/i }));
        expect(onSelect).toHaveBeenCalledTimes(1);
        const arg = onSelect.mock.calls[0]![0] as Date;
        expect(arg.getDate()).toBe(10);
        expect(arg.getMonth()).toBe(10);
    });

    it(`disableFuture disables every day after today`, () => {
        const today = new Date();
        const visibleMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        render(<Calendar month={visibleMonth} disableFuture />);
        const dayAfter = new Date(today);
        dayAfter.setDate(today.getDate() + 1);
        // Future day on the same month — should be disabled. We look for a
        // day cell whose accessible name contains tomorrow's date string.
        const monthLong = visibleMonth.toLocaleDateString(`en-US`, { month: `long` });
        const matcher = new RegExp(`${monthLong} ${dayAfter.getDate()}\\b`);
        const all = screen.queryAllByRole(`button`, { name: matcher });
        // Only assert when tomorrow exists inside the visible month grid.
        if (all.length > 0) {
            expect(all[0]).toBeDisabled();
        }
    });

    // Regression for finding 159: in a long-lived SPA the disableFuture
    // boundary must not stay frozen at the mount-time "today" across midnight.
    // A tab returning to visibility after the day rolls over must re-enable the
    // formerly-future day.
    describe(`disableFuture day-boundary rollover`, () => {
        afterEach(() => {
            vi.useRealTimers();
        });

        it(`re-enables the new day after midnight when the tab regains visibility`, () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date(2026, 10, 15, 23, 59, 0));

            const visibleMonth = new Date(2026, 10, 1);
            const { container } = render(<Calendar month={visibleMonth} disableFuture />);

            // With showOutsideDays=false only in-month day cells carry
            // `data-day`, in order, so index 15 is November 16th's gridcell.
            // react-day-picker stamps `data-disabled="true"` on disabled days
            // and drops the attribute when the day becomes selectable — a
            // format-agnostic handle for the boundary.
            const nov16Disabled = () =>
                container
                    .querySelectorAll(`[role="gridcell"][data-day]`)[15]
                    ?.getAttribute(`data-disabled`);

            // Mounted at 23:59 on the 15th, so the 16th is still "future".
            expect(nov16Disabled()).toBe(`true`);

            // Cross midnight into the 16th, then simulate the tab regaining focus.
            act(() => {
                vi.setSystemTime(new Date(2026, 10, 16, 0, 1, 0));
                document.dispatchEvent(new Event(`visibilitychange`));
            });

            expect(nov16Disabled()).toBeNull();
        });
    });

    it(`navigates to the next month when the next-month button is clicked`, async () => {
        const user = userEvent.setup();
        const Controlled = () => {
            const [m, setM] = useState(NOV_2026);
            return (
                <>
                    <Calendar month={m} onMonthChange={setM} />
                    <span data-testid={`label`}>{m.getMonth()}</span>
                </>
            );
        };
        render(<Controlled />);
        await user.click(screen.getByRole(`button`, { name: /next month/i }));
        // November (10) → December (11).
        expect(screen.getByTestId(`label`)).toHaveTextContent(`11`);
    });

    // Regression for finding 133: keyboard users must be able to select a day.
    // Enter / Space on a focused day button fires a native click with
    // `detail === 0`, which the CalendarDayButton routes to selection.
    it(`selects a day via keyboard (Enter on a focused day)`, async () => {
        const user = userEvent.setup();
        const onSelect = vi.fn();
        render(<Calendar month={NOV_2026} mode={`single`} onSelect={onSelect} />);
        const day = screen.getByRole(`button`, { name: /Tuesday, November 10/i });
        day.focus();
        await user.keyboard(`{Enter}`);
        expect(onSelect).toHaveBeenCalledTimes(1);
        const arg = onSelect.mock.calls[0]![0] as Date;
        expect(arg.getDate()).toBe(10);
    });

    // Regression for finding 133: keyboard month navigation.
    it(`navigates months via keyboard (Enter on the next-month button)`, async () => {
        const user = userEvent.setup();
        const Controlled = () => {
            const [m, setM] = useState(NOV_2026);
            return (
                <>
                    <Calendar month={m} onMonthChange={setM} />
                    <span data-testid={`label`}>{m.getMonth()}</span>
                </>
            );
        };
        render(<Controlled />);
        const next = screen.getByRole(`button`, { name: /next month/i });
        next.focus();
        await user.keyboard(`{Enter}`);
        expect(screen.getByTestId(`label`)).toHaveTextContent(`11`);
    });

    // Regression for finding 134: the year picker is a focus-managed dialog —
    // opening moves focus inside it, and any close path restores focus to the
    // caption year button that opened it.
    it(`opens the year picker as a dialog and restores focus on Escape`, async () => {
        const user = userEvent.setup();
        render(<Calendar month={NOV_2026} />);
        const yearButton = screen.getByRole(`button`, { name: /select year 2026/i });
        yearButton.focus();
        await user.keyboard(`{Enter}`);

        const dialog = screen.getByRole(`dialog`, { name: /year picker/i });
        expect(dialog).toBeInTheDocument();
        // Focus moved into the dialog (not left on <body>).
        expect(dialog).toContainElement(document.activeElement as HTMLElement);

        await user.keyboard(`{Escape}`);
        expect(screen.queryByRole(`dialog`)).not.toBeInTheDocument();
        expect(yearButton).toHaveFocus();
    });

    // Regression for finding 134: picking a year updates the month and closes
    // the picker via keyboard.
    it(`selects a year via keyboard and closes the picker`, async () => {
        const user = userEvent.setup();
        const onMonthChange = vi.fn();
        render(<Calendar month={NOV_2026} onMonthChange={onMonthChange} />);
        await user.click(screen.getByRole(`button`, { name: /select year 2026/i }));
        const yearCell = screen.getByRole(`button`, { name: `2028` });
        yearCell.focus();
        await user.keyboard(`{Enter}`);
        expect(screen.queryByRole(`dialog`)).not.toBeInTheDocument();
        expect(onMonthChange).toHaveBeenCalledTimes(1);
        expect((onMonthChange.mock.calls[0]![0] as Date).getFullYear()).toBe(2028);
    });

    // Regression for finding 164: the calendar honours an explicit `locale`
    // override so month captions are localized (here: German).
    it(`localizes the month caption via the locale prop`, () => {
        render(<Calendar month={DEC_2026} locale={deLocale} />);
        // German month name for December is "Dezember".
        expect(screen.getByText(/Dezember/)).toBeInTheDocument();
    });
});
