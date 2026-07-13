import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import Scheduler from "./Scheduler";
import type { ScheduleItem } from "./types";

afterEach(cleanup);

const at = (h: number, mi = 0) => new Date(2026, 5, 16, h, mi); // 16 Jun 2026
const FOCUS = new Date(2026, 5, 16);

const EVENTS: ScheduleItem[] = [
    { id: `a`, title: `Standup`, start: at(9), end: at(9, 30) },
    { id: `b`, title: `Lunch`, start: at(12), end: at(13), color: `#e11d48` },
    {
        id: `c`,
        title: `All-hands`,
        start: new Date(2026, 5, 18),
        end: new Date(2026, 5, 19),
        allDay: true
    }
];

describe(`Scheduler`, () => {
    it(`renders the month view: toolbar, group label, and an event chip`, () => {
        render(<Scheduler events={EVENTS} defaultDate={FOCUS} defaultView={`month`} />);
        expect(screen.getByRole(`group`, { name: /event calendar/i })).toBeInTheDocument();
        expect(screen.getByRole(`button`, { name: `Today` })).toBeInTheDocument();
        expect(screen.getAllByText(`Standup`).length).toBeGreaterThan(0);
    });

    it(`lists events grouped by day in agenda view`, () => {
        render(<Scheduler events={EVENTS} defaultDate={FOCUS} defaultView={`agenda`} />);
        expect(screen.getByText(`Standup`)).toBeInTheDocument();
        expect(screen.getByText(`Lunch`)).toBeInTheDocument();
        expect(screen.getByText(`All-hands`)).toBeInTheDocument();
    });

    it(`shows the agenda empty state when there are no events`, () => {
        render(<Scheduler events={[]} defaultDate={FOCUS} defaultView={`agenda`} />);
        expect(screen.getByText(`No events`)).toBeInTheDocument();
    });

    it(`renders the time grid (week) with the all-day band`, () => {
        render(<Scheduler events={EVENTS} defaultDate={FOCUS} defaultView={`week`} />);
        expect(screen.getByText(`All day`)).toBeInTheDocument();
    });

    it(`renders a single day column in day view`, () => {
        render(<Scheduler events={EVENTS} defaultDate={FOCUS} defaultView={`day`} />);
        // The clicked event is reachable as a button labelled by its title.
        expect(screen.getByRole(`button`, { name: /Standup/ })).toBeInTheDocument();
    });

    it(`fires onSelectItem when an event is clicked`, async () => {
        const onSelectItem = vi.fn();
        render(
            <Scheduler
                events={EVENTS}
                defaultDate={FOCUS}
                defaultView={`agenda`}
                onSelectItem={onSelectItem}
            />
        );
        await userEvent.click(screen.getByText(`Standup`));
        expect(onSelectItem).toHaveBeenCalledWith(expect.objectContaining({ id: `a` }));
    });

    it(`fires onSelectSlot with an all-day slot when an empty month cell is clicked`, async () => {
        const onSelectSlot = vi.fn();
        render(
            <Scheduler
                events={[]}
                defaultDate={FOCUS}
                defaultView={`month`}
                onSelectSlot={onSelectSlot}
            />
        );
        const cells = screen.getAllByRole(`button`, { name: /Add event/i });
        await userEvent.click(cells[8]);
        expect(onSelectSlot).toHaveBeenCalledWith(
            expect.objectContaining({ allDay: true, view: `month` })
        );
    });

    it(`switches the view via the toolbar and reports it (uncontrolled)`, async () => {
        const onViewChange = vi.fn();
        render(
            <Scheduler
                events={EVENTS}
                defaultDate={FOCUS}
                defaultView={`month`}
                onViewChange={onViewChange}
            />
        );
        await userEvent.click(screen.getByRole(`tab`, { name: `Agenda` }));
        expect(onViewChange).toHaveBeenCalledWith(`agenda`);
        // And the agenda content actually rendered.
        expect(screen.getByText(`Lunch`)).toBeInTheDocument();
    });

    it(`navigates to the next month when the next button is pressed`, async () => {
        const onNavigate = vi.fn();
        render(
            <Scheduler
                events={EVENTS}
                defaultDate={FOCUS}
                defaultView={`month`}
                onNavigate={onNavigate}
            />
        );
        await userEvent.click(screen.getByRole(`button`, { name: `Next` }));
        expect(onNavigate).toHaveBeenCalledTimes(1);
        const [nextDate] = onNavigate.mock.calls[0];
        expect((nextDate as Date).getMonth()).toBe(6); // July
    });

    it(`makes only editable items draggable when onItemMove is set`, () => {
        const items: ScheduleItem[] = [
            { id: `m`, title: `Movable`, start: at(9), end: at(10), editable: true },
            { id: `f`, title: `Fixed`, start: at(11), end: at(12) }
        ];
        render(
            <Scheduler
                events={items}
                defaultDate={FOCUS}
                defaultView={`week`}
                onItemMove={vi.fn()}
            />
        );
        expect(screen.getByRole(`button`, { name: /Movable/ }).className).toMatch(/cursor-grab/);
        expect(screen.getByRole(`button`, { name: /Fixed/ }).className).not.toMatch(/cursor-grab/);
    });

    it(`reschedules an editable item by keyboard (ArrowDown nudges one slot, keeps duration) and ignores fixed items`, () => {
        const onItemMove = vi.fn();
        const items: ScheduleItem[] = [
            { id: `m`, title: `Movable`, start: at(9), end: at(10), editable: true },
            { id: `f`, title: `Fixed`, start: at(11), end: at(12) }
        ];
        render(
            <Scheduler
                events={items}
                defaultDate={FOCUS}
                defaultView={`week`}
                slotMinutes={30}
                onItemMove={onItemMove}
            />
        );
        fireEvent.keyDown(screen.getByRole(`button`, { name: /Movable/ }), { key: `ArrowDown` });
        expect(onItemMove).toHaveBeenCalledTimes(1);
        const change = onItemMove.mock.calls[0]![1];
        expect(change.start.getTime()).toBe(at(9, 30).getTime()); // +1 slot
        expect(change.end.getTime() - change.start.getTime()).toBe(60 * 60_000); // duration kept

        // A non-editable item exposes no keyboard handler → no move.
        fireEvent.keyDown(screen.getByRole(`button`, { name: /Fixed/ }), { key: `ArrowDown` });
        expect(onItemMove).toHaveBeenCalledTimes(1);
    });

    it(`leaves editable items non-draggable without an onItemMove handler`, () => {
        const items: ScheduleItem[] = [
            { id: `m`, title: `Movable`, start: at(9), end: at(10), editable: true }
        ];
        render(<Scheduler events={items} defaultDate={FOCUS} defaultView={`week`} />);
        expect(screen.getByRole(`button`, { name: /Movable/ }).className).not.toMatch(/cursor-grab/);
    });

    it(`creates a slot at a sensible default time on keyboard activation instead of minHour`, () => {
        const onSelectSlot = vi.fn();
        render(
            <Scheduler
                events={[]}
                defaultDate={FOCUS}
                defaultView={`day`}
                minHour={0}
                onSelectSlot={onSelectSlot}
            />
        );
        // A keyboard (Enter/Space) activation synthesises a click with
        // `detail === 0` and no pointer coordinates; without the fallback the
        // slot would silently land at minHour (00:00).
        fireEvent.click(screen.getByRole(`button`, { name: /Add event/i }), { detail: 0 });
        expect(onSelectSlot).toHaveBeenCalledTimes(1);
        const slot = onSelectSlot.mock.calls[0]![0];
        expect(slot.allDay).toBe(false);
        expect(slot.view).toBe(`day`);
        expect(slot.start.getHours()).toBe(9); // default working hour, not minHour
    });

    it(`does not start a drag on a non-primary pointer button (right-click)`, () => {
        const items: ScheduleItem[] = [
            { id: `m`, title: `Movable`, start: at(9), end: at(10), editable: true }
        ];
        render(
            <Scheduler events={items} defaultDate={FOCUS} defaultView={`week`} onItemMove={vi.fn()} />
        );
        const btn = screen.getByRole(`button`, { name: /Movable/ });
        // Right button must NOT begin a drag (no ghost / dimmed source).
        fireEvent.pointerDown(btn, { button: 2, isPrimary: true });
        expect(btn.className).not.toMatch(/opacity-40/);
        // The primary button does begin the drag (source dims to opacity-40).
        fireEvent.pointerDown(btn, { button: 0, isPrimary: true });
        expect(btn.className).toMatch(/opacity-40/);
    });

    it(`abandons an in-flight drag on pointercancel without committing a move`, () => {
        const onItemMove = vi.fn();
        const items: ScheduleItem[] = [
            { id: `m`, title: `Movable`, start: at(9), end: at(10), editable: true }
        ];
        render(
            <Scheduler
                events={items}
                defaultDate={FOCUS}
                defaultView={`week`}
                onItemMove={onItemMove}
            />
        );
        const btn = screen.getByRole(`button`, { name: /Movable/ });
        fireEvent.pointerDown(btn, { button: 0, isPrimary: true });
        expect(btn.className).toMatch(/opacity-40/);
        fireEvent.pointerCancel(window);
        // Drag state cleared: the source is no longer dimmed…
        expect(btn.className).not.toMatch(/opacity-40/);
        // …and a later pointerup does not commit the abandoned move.
        fireEvent.pointerUp(window);
        expect(onItemMove).not.toHaveBeenCalled();
    });

    it(`aborts an in-flight drag on Escape without committing a move`, () => {
        const onItemMove = vi.fn();
        const items: ScheduleItem[] = [
            { id: `m`, title: `Movable`, start: at(9), end: at(10), editable: true }
        ];
        render(
            <Scheduler
                events={items}
                defaultDate={FOCUS}
                defaultView={`week`}
                onItemMove={onItemMove}
            />
        );
        const btn = screen.getByRole(`button`, { name: /Movable/ });
        fireEvent.pointerDown(btn, { button: 0, isPrimary: true });
        expect(btn.className).toMatch(/opacity-40/);
        fireEvent.keyDown(window, { key: `Escape` });
        expect(btn.className).not.toMatch(/opacity-40/);
        fireEvent.pointerUp(window);
        expect(onItemMove).not.toHaveBeenCalled();
    });

    it(`announces empty-slot cells with a fully localized date (no hardcoded English toDateString)`, () => {
        // toDateString() would announce "Mon Jun 15 2026" to a German user's
        // screen reader; the label must follow the resolved locale instead.
        render(
            <Scheduler events={[]} defaultDate={FOCUS} defaultView={`month`} locale={`de-DE`} />
        );
        const cells = screen.getAllByRole(`button`, { name: /Add event/i });
        // Every cell carries a German-formatted long date, never a "Jun"/"Mon"
        // English abbreviation from toDateString().
        expect(cells.some((c) => /Juni/.test(c.getAttribute(`aria-label`) ?? ``))).toBe(true);
        expect(cells.every((c) => !/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/.test(c.getAttribute(`aria-label`) ?? ``))).toBe(true);
    });

    it(`localizes the week/day grid empty-slot aria-labels too`, () => {
        render(<Scheduler events={[]} defaultDate={FOCUS} defaultView={`day`} locale={`de-DE`} />);
        const cell = screen.getByRole(`button`, { name: /Add event/i });
        expect(cell.getAttribute(`aria-label`)).toMatch(/Juni/);
        expect(cell.getAttribute(`aria-label`)).not.toMatch(/\bJun\b/);
    });

    it(`numbers agenda weeks by the locale week start, not always ISO`, () => {
        // 2026-01-04 is a Sunday. With a Sunday-start (en-US) week it is already
        // in week 2 of the local numbering, whereas ISO (Monday-based) still
        // calls that day week 1. Assert the local numbering is used.
        const jan = new Date(2026, 0, 4);
        render(
            <Scheduler
                events={[{ id: `x`, title: `Sun event`, start: jan, end: new Date(2026, 0, 4, 1) }]}
                defaultDate={jan}
                defaultView={`agenda`}
                locale={`en-US`}
                weekStartsOn={0}
            />
        );
        // Local (Sunday-start) week for 2026-01-04 is 2; ISO would be 1.
        expect(screen.getByText(/Wk\s*2/)).toBeInTheDocument();
    });

    it(`marks events clipped by minHour/maxHour with a flattened edge affordance`, () => {
        // 06:00–09:00 with minHour 7 starts before the window → clipped top.
        const items: ScheduleItem[] = [
            { id: `c`, title: `Early`, start: at(6), end: at(9) }
        ];
        render(
            <Scheduler
                events={items}
                defaultDate={FOCUS}
                defaultView={`day`}
                minHour={7}
                maxHour={19}
            />
        );
        const block = screen.getByRole(`button`, { name: /Early/ });
        // The clipped top edge is flattened so it reads as "continues above".
        expect(block.className).toMatch(/rounded-t-none/);
    });

    it(`does not flatten edges for an event fully inside the window`, () => {
        const items: ScheduleItem[] = [
            { id: `c`, title: `Midday`, start: at(10), end: at(11) }
        ];
        render(
            <Scheduler
                events={items}
                defaultDate={FOCUS}
                defaultView={`day`}
                minHour={7}
                maxHour={19}
            />
        );
        const block = screen.getByRole(`button`, { name: /Midday/ });
        expect(block.className).not.toMatch(/rounded-t-none/);
        expect(block.className).not.toMatch(/rounded-b-none/);
    });

    it(`focuses an editable block on pointerdown so a click-then-Arrow nudge works`, () => {
        // startDrag calls preventDefault (to stop text selection), which also
        // cancels the browser's default click-to-focus; it must restore focus
        // explicitly or the keyboard reschedule silently never receives keys.
        const onItemMove = vi.fn();
        const items: ScheduleItem[] = [
            { id: `m`, title: `Movable`, start: at(9), end: at(10), editable: true }
        ];
        render(
            <Scheduler
                events={items}
                defaultDate={FOCUS}
                defaultView={`week`}
                onItemMove={onItemMove}
            />
        );
        const btn = screen.getByRole(`button`, { name: /Movable/ });
        fireEvent.pointerDown(btn, { button: 0, isPrimary: true });
        expect(document.activeElement).toBe(btn);
        // End the drag so it doesn't leave global listeners active.
        fireEvent.pointerUp(window);
    });

    it(`advances the now-indicator over time via a minute timer`, () => {
        vi.useFakeTimers();
        try {
            vi.setSystemTime(new Date(2026, 5, 16, 10, 0, 0));
            const { container } = render(
                <Scheduler events={[]} defaultDate={FOCUS} defaultView={`day`} nowIndicator />
            );
            const lineAt = () => {
                const el = container.querySelector<HTMLElement>(`.bg-destructive.h-px`);
                return el?.parentElement?.style.top ?? null;
            };
            const before = lineAt();
            expect(before).not.toBeNull();
            // Advance 31 minutes of wall-clock time; the minute timer must move
            // the now-line down rather than leaving it frozen at render time.
            act(() => {
                vi.advanceTimersByTime(31 * 60_000);
            });
            const after = lineAt();
            expect(after).not.toBeNull();
            expect(after).not.toBe(before);
        } finally {
            vi.useRealTimers();
        }
    });
});
