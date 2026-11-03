import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Step, Steps } from "./steps";

const renderSteps = (current = 1, orientation: `horizontal` | `vertical` = `horizontal`) =>
    render(
        <Steps current={current} orientation={orientation}>
            <Step title={`One`} description={`First step`} />
            <Step title={`Two`} />
            <Step title={`Three`} />
        </Steps>
    );

describe(`Steps`, () => {
    it(`derives completed / current / upcoming from current index`, () => {
        renderSteps(1);
        const items = screen.getAllByRole(`listitem`);
        expect(items).toHaveLength(3);
        expect(items[0]).toHaveAttribute(`data-status`, `completed`);
        expect(items[1]).toHaveAttribute(`data-status`, `current`);
        expect(items[2]).toHaveAttribute(`data-status`, `upcoming`);
    });

    it(`marks the current step with aria-current`, () => {
        renderSteps(1);
        const items = screen.getAllByRole(`listitem`);
        expect(items[1]).toHaveAttribute(`aria-current`, `step`);
        expect(items[0]).not.toHaveAttribute(`aria-current`);
        expect(items[2]).not.toHaveAttribute(`aria-current`);
    });

    it(`renders titles and descriptions`, () => {
        renderSteps();
        expect(screen.getByText(`One`)).toBeInTheDocument();
        expect(screen.getByText(`First step`)).toBeInTheDocument();
        expect(screen.getByText(`Two`)).toBeInTheDocument();
        expect(screen.getByText(`Three`)).toBeInTheDocument();
    });

    it(`reflects orientation on the list and respects it for layout`, () => {
        const { rerender } = renderSteps(0, `horizontal`);
        const horizontalList = screen.getByRole(`list`);
        expect(horizontalList).toHaveAttribute(`data-orientation`, `horizontal`);
        // aria-orientation is invalid on the implicit list role — orientation
        // is exposed only as a data attribute, never as ARIA.
        expect(horizontalList).not.toHaveAttribute(`aria-orientation`);

        rerender(
            <Steps current={0} orientation={`vertical`}>
                <Step title={`One`} />
                <Step title={`Two`} />
            </Steps>
        );
        const verticalList = screen.getByRole(`list`);
        expect(verticalList).toHaveAttribute(`data-orientation`, `vertical`);
        expect(verticalList).not.toHaveAttribute(`aria-orientation`);
    });

    it(`allows per-step status override`, () => {
        render(
            <Steps current={0}>
                <Step title={`One`} />
                <Step title={`Two`} status={`completed`} />
                <Step title={`Three`} status={`current`} />
            </Steps>
        );
        const items = screen.getAllByRole(`listitem`);
        expect(items[0]).toHaveAttribute(`data-status`, `current`);
        expect(items[1]).toHaveAttribute(`data-status`, `completed`);
        expect(items[2]).toHaveAttribute(`data-status`, `current`);
    });

    it(`selection mode never marks earlier steps as completed`, () => {
        render(
            <Steps current={1} mode={`selection`}>
                <Step title={`One`} />
                <Step title={`Two`} />
                <Step title={`Three`} />
            </Steps>
        );
        const items = screen.getAllByRole(`listitem`);
        // index 0 is "before" current — would be "completed" in progress mode,
        // but in selection mode it must stay non-completed.
        expect(items[0]).toHaveAttribute(`data-status`, `upcoming`);
        expect(items[1]).toHaveAttribute(`data-status`, `current`);
        expect(items[2]).toHaveAttribute(`data-status`, `upcoming`);
    });

    it(`selection mode shows the step number on every step (no check icons)`, () => {
        const { container } = render(
            <Steps current={1} mode={`selection`}>
                <Step title={`One`} />
                <Step title={`Two`} />
                <Step title={`Three`} />
            </Steps>
        );
        // Numbers visible inside the indicators.
        const indicators = container.querySelectorAll(`span[data-status]`);
        const numberTexts = Array.from(indicators)
            .filter((el) => /^[123]$/.test(el.textContent?.trim() ?? ``))
            .map((el) => el.textContent?.trim());
        expect(numberTexts).toEqual([`1`, `2`, `3`]);
        // No SVGs in indicators — lucide Check renders as <svg>.
        expect(container.querySelector(`span[data-status] svg`)).toBeNull();
    });

    it(`horizontal: first step left-aligned, middle centered, last right-aligned`, () => {
        const { container } = renderSteps(0, `horizontal`);
        const items = screen.getAllByRole(`listitem`);
        // The label container is the second child of each <li>: indicator-row, then label-row.
        const labelRow = (li: Element) => li.children[1] as HTMLElement;
        expect(labelRow(items[0]!).className).toMatch(/items-start/);
        expect(labelRow(items[0]!).className).toMatch(/text-left/);
        expect(labelRow(items[1]!).className).toMatch(/items-center/);
        expect(labelRow(items[1]!).className).toMatch(/text-center/);
        expect(labelRow(items[2]!).className).toMatch(/items-end/);
        expect(labelRow(items[2]!).className).toMatch(/text-right/);
        // Sanity: middle step gets a connector both before and after the dot.
        const middle = items[1]!;
        expect(middle.querySelector(`[data-connector="before"]`)).not.toBeNull();
        expect(middle.querySelector(`[data-connector="after"]`)).not.toBeNull();
        // First step: only after-connector. Last step: only before-connector.
        expect(items[0]!.querySelector(`[data-connector="before"]`)).toBeNull();
        expect(items[0]!.querySelector(`[data-connector="after"]`)).not.toBeNull();
        expect(items[2]!.querySelector(`[data-connector="before"]`)).not.toBeNull();
        expect(items[2]!.querySelector(`[data-connector="after"]`)).toBeNull();
        // The unused `container` variable would be unused otherwise — assert ol exists too.
        expect(container.querySelector(`ol`)).not.toBeNull();
    });

    it(`endAlignment="side" gives first/last half flex weight to keep indicators evenly spaced`, () => {
        render(
            <Steps current={0}>
                <Step title={`One`} />
                <Step title={`Two`} />
                <Step title={`Three`} />
                <Step title={`Four`} />
            </Steps>
        );
        const items = screen.getAllByRole(`listitem`);
        // Default is "side" — every li carries the data-end-alignment attribute.
        for (const li of items) {
            expect(li).toHaveAttribute(`data-end-alignment`, `side`);
        }
        // First and last get half-flex; middle steps get full flex-1.
        expect(items[0]!.className).toMatch(/flex-\[0\.5\]/);
        expect(items[items.length - 1]!.className).toMatch(/flex-\[0\.5\]/);
        expect(items[1]!.className).toMatch(/flex-1/);
        expect(items[2]!.className).toMatch(/flex-1/);
        expect(items[1]!.className).not.toMatch(/flex-\[0\.5\]/);
    });

    it(`endAlignment="center" centers every label and gives every step equal flex weight`, () => {
        render(
            <Steps current={0} endAlignment={`center`}>
                <Step title={`One`} />
                <Step title={`Two`} />
                <Step title={`Three`} />
                <Step title={`Four`} />
            </Steps>
        );
        const items = screen.getAllByRole(`listitem`);
        const labelRow = (li: Element) => li.children[1] as HTMLElement;
        for (const li of items) {
            expect(li).toHaveAttribute(`data-end-alignment`, `center`);
            // No half-flex columns — every step takes flex-1.
            expect(li.className).toMatch(/flex-1/);
            expect(li.className).not.toMatch(/flex-\[0\.5\]/);
            expect(labelRow(li).className).toMatch(/items-center/);
            expect(labelRow(li).className).toMatch(/text-center/);
            // No text-left / text-right escaped onto first or last.
            expect(labelRow(li).className).not.toMatch(/text-left/);
            expect(labelRow(li).className).not.toMatch(/text-right/);
        }
    });

    it(`endAlignment is ignored in vertical orientation`, () => {
        render(
            <Steps current={0} orientation={`vertical`} endAlignment={`center`}>
                <Step title={`One`} />
                <Step title={`Two`} />
            </Steps>
        );
        const items = screen.getAllByRole(`listitem`);
        // Vertical layout does not write the data-end-alignment attribute on the <li>.
        for (const li of items) {
            expect(li).not.toHaveAttribute(`data-end-alignment`);
        }
    });

    it(`vertical layout is unaffected by the horizontal alignment rules`, () => {
        renderSteps(0, `vertical`);
        const items = screen.getAllByRole(`listitem`);
        // No horizontal alignment classes injected on any label in vertical mode.
        for (const li of items) {
            expect(li.className).not.toMatch(/text-right/);
            expect(li.className).not.toMatch(/items-end/);
        }
    });

    it(`loading=true renders an indeterminate spinner ring around the indicator`, () => {
        const { container } = render(
            <Steps current={0}>
                <Step title={`Upload`} loading />
                <Step title={`Done`} />
            </Steps>
        );
        const ring = container.querySelector(
            `svg[data-loading="indeterminate"]`
        );
        expect(ring).not.toBeNull();
        // Indeterminate ring is the one that spins.
        expect(ring!.getAttribute(`class`) ?? ``).toMatch(/animate-spin/);
        // No progressbar role on the indeterminate variant.
        expect(ring!.getAttribute(`role`)).toBeNull();
        // The numeric badge is still present alongside the ring.
        expect(container.querySelector(`span[data-status="current"]`)).not.toBeNull();
    });

    it(`loading={number} renders a determinate progress ring with aria-valuenow`, () => {
        const { container, rerender } = render(
            <Steps current={0}>
                <Step title={`Upload`} loading={42} />
                <Step title={`Done`} />
            </Steps>
        );
        const ring = container.querySelector(
            `svg[data-loading="determinate"]`
        ) as SVGElement | null;
        expect(ring).not.toBeNull();
        // Progressbar semantics live on the visible wrapper span, not the
        // aria-hidden ring (which an SR would never announce).
        expect(ring!.getAttribute(`role`)).toBeNull();
        const progressbar = screen.getByRole(`progressbar`);
        expect(progressbar).toHaveAttribute(`aria-valuenow`, `42`);
        expect(progressbar).toHaveAttribute(`aria-valuemin`, `0`);
        expect(progressbar).toHaveAttribute(`aria-valuemax`, `100`);
        // Determinate ring does not spin.
        expect(ring!.getAttribute(`class`) ?? ``).not.toMatch(/animate-spin/);

        // Values out of range are clamped.
        rerender(
            <Steps current={0}>
                <Step title={`Upload`} loading={150} />
                <Step title={`Done`} />
            </Steps>
        );
        expect(screen.getByRole(`progressbar`)).toHaveAttribute(
            `aria-valuenow`,
            `100`
        );

        rerender(
            <Steps current={0}>
                <Step title={`Upload`} loading={-25} />
                <Step title={`Done`} />
            </Steps>
        );
        expect(screen.getByRole(`progressbar`)).toHaveAttribute(
            `aria-valuenow`,
            `0`
        );
    });

    it(`omitting loading renders no ring overlay`, () => {
        const { container } = render(
            <Steps current={0}>
                <Step title={`Upload`} />
                <Step title={`Done`} />
            </Steps>
        );
        expect(container.querySelector(`svg[data-loading]`)).toBeNull();
    });

    it(`the current (active) marker has no colour break — both its connectors are muted`, () => {
        // This is the reported bug: on the active step the incoming line was
        // primary and the outgoing line muted, so the spinning marker sat on a
        // half-white/half-grey line. The active marker must now be uniform: the
        // primary progress run ends one marker EARLIER (at the last completed
        // step), so both sides of the current marker are muted. Assert this for
        // the current step at every interior index so the fix is not
        // index-specific.
        const isPrimary = (el: Element | null) =>
            el ? /bg-primary/.test(el.className) : null;
        for (const current of [1, 2]) {
            const { container, unmount } = render(
                <Steps current={current}>
                    <Step title={`One`} />
                    <Step title={`Two`} />
                    <Step title={`Three`} />
                    <Step title={`Four`} />
                </Steps>
            );
            const li = container.querySelectorAll(`li`)[current]!;
            expect(li).toHaveAttribute(`data-status`, `current`);
            expect(isPrimary(li.querySelector(`[data-connector="before"]`))).toBe(
                false
            );
            expect(isPrimary(li.querySelector(`[data-connector="after"]`))).toBe(
                false
            );
            unmount();
        }
    });

    it(`horizontal segment between two markers is a single colour (both half-spans agree)`, () => {
        // The segment between step i and step i+1 is after(i) + before(i+1).
        // For an unbroken line the two must match on every adjacent pair.
        render(
            <Steps current={2}>
                <Step title={`One`} />
                <Step title={`Two`} />
                <Step title={`Three`} />
                <Step title={`Four`} />
            </Steps>
        );
        const items = screen.getAllByRole(`listitem`);
        const isPrimary = (el: Element | null) =>
            el ? /bg-primary/.test(el.className) : null;
        for (let i = 0; i < items.length - 1; i++) {
            const after = isPrimary(items[i]!.querySelector(`[data-connector="after"]`));
            const before = isPrimary(
                items[i + 1]!.querySelector(`[data-connector="before"]`)
            );
            expect(after).toBe(before);
        }
    });

    it(`horizontal: primary connector run covers only fully-completed segments and stops before the current marker`, () => {
        // current=2 → steps 0,1 completed, step 2 current. The traversed
        // (primary) line is the single segment 0→1 (both completed). The 1→2
        // segment (into the current marker) is muted, and the current marker
        // itself has no primary connector on either side.
        render(
            <Steps current={2}>
                <Step title={`One`} />
                <Step title={`Two`} />
                <Step title={`Three`} />
                <Step title={`Four`} />
            </Steps>
        );
        const items = screen.getAllByRole(`listitem`);
        const cls = (li: Element, side: string) =>
            li.querySelector(`[data-connector="${side}"]`)?.className ?? ``;
        // Segment 0→1: both halves primary.
        expect(cls(items[0]!, `after`)).toMatch(/bg-primary/);
        expect(cls(items[1]!, `before`)).toMatch(/bg-primary/);
        // Segment 1→2 (into current): both halves muted — no partial fill.
        expect(cls(items[1]!, `after`)).toMatch(/bg-border/);
        expect(cls(items[2]!, `before`)).toMatch(/bg-border/);
        // Current marker (step 2) has muted connectors on both sides.
        expect(cls(items[2]!, `after`)).toMatch(/bg-border/);
    });

    it(`selection mode keeps every connector muted (no primary progress line)`, () => {
        render(
            <Steps current={2} mode={`selection`}>
                <Step title={`One`} />
                <Step title={`Two`} />
                <Step title={`Three`} />
            </Steps>
        );
        const connectors = document.querySelectorAll(`[data-connector]`);
        expect(connectors.length).toBeGreaterThan(0);
        for (const c of connectors) {
            expect(c.className).toMatch(/bg-border/);
            expect(c.className).not.toMatch(/bg-primary/);
        }
    });

    it(`vertical connector is primary only between two completed steps, muted into the current marker`, () => {
        render(
            <Steps orientation={`vertical`} current={2}>
                <Step title={`One`} />
                <Step title={`Two`} />
                <Step title={`Three`} />
                <Step title={`Four`} />
            </Steps>
        );
        const items = screen.getAllByRole(`listitem`);
        // Vertical connector is the w-px span in each step's indicator column.
        const conn = (li: Element) => li.querySelector(`span[class*="w-px"]`);
        // 0→1 (both completed): primary.
        expect(conn(items[0]!)?.className).toMatch(/bg-primary/);
        // 1→2 (into current): muted — no primary bleeding into the active step.
        expect(conn(items[1]!)?.className).toMatch(/bg-border/);
        // 2→3 (current→upcoming): muted.
        expect(conn(items[2]!)?.className).toMatch(/bg-border/);
    });

    it(`loading marker slot reserves the ring's 36px box so an overflow ancestor cannot clip it`, () => {
        // The clipping bug: the wrapper hugged the 28px indicator, so the 36px
        // ring poked past it into any ancestor's overflow-clip region. The
        // wrapper must be sized to the ring (h-9 w-9 = 36px) and the ring must
        // fill it (inset-0), so the ring lives inside the slot's own layout box.
        const { container } = render(
            <Steps current={0}>
                <Step title={`Upload`} loading />
                <Step title={`Done`} />
            </Steps>
        );
        const progressbar = screen.getByRole(`progressbar`);
        // Slot reserves the full ring footprint, not just the 28px indicator.
        expect(progressbar.className).toMatch(/h-9/);
        expect(progressbar.className).toMatch(/w-9/);
        // Ring fills the slot instead of bleeding 4px past it (`-inset-1`).
        const ring = container.querySelector(`svg[data-loading]`)!;
        expect(ring.getAttribute(`class`) ?? ``).toMatch(/inset-0/);
        expect(ring.getAttribute(`class`) ?? ``).not.toMatch(/-inset-1/);
        // The 28px indicator circle is still present and centred in the slot.
        const indicator = progressbar.querySelector(`span[data-status]`)!;
        expect(indicator.className).toMatch(/h-7/);
        expect(indicator.className).toMatch(/w-7/);
        expect(progressbar.className).toMatch(/items-center/);
        expect(progressbar.className).toMatch(/justify-center/);
    });

    it(`throws when <Step> is rendered outside <Steps>`, () => {
        const spy = vi.spyOn(console, `error`).mockImplementation(() => undefined);
        expect(() => render(<Step title={`Orphan`} />)).toThrow(
            /must be rendered inside <Steps>/
        );
        spy.mockRestore();
    });

    it(`renders an onClick step as a focusable native button that fires the handler`, () => {
        const onClick = vi.fn();
        render(
            <Steps current={0} mode={`selection`}>
                <Step title={`One`} onClick={onClick} />
                <Step title={`Two`} onClick={() => undefined} />
            </Steps>
        );
        const buttons = screen.getAllByRole(`button`);
        // Every clickable step is a real <button> → keyboard-operable (Enter /
        // Space) and focusable by default, with a visible focus ring.
        expect(buttons).toHaveLength(2);
        expect(buttons[0]!.tagName).toBe(`BUTTON`);
        expect(buttons[0]!).toHaveClass(`focus-visible:ring-2`);
        expect(buttons[0]!).toHaveAccessibleName(`One`);
        // The click bubbles from the button to the <li>'s onClick handler.
        fireEvent.click(buttons[0]!);
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it(`does not wrap a non-interactive step (no onClick) in a button`, () => {
        render(
            <Steps current={0}>
                <Step title={`One`} />
                <Step title={`Two`} />
            </Steps>
        );
        expect(screen.queryByRole(`button`)).toBeNull();
    });

    it(`wraps a vertical onClick step in a button too`, () => {
        const onClick = vi.fn();
        render(
            <Steps current={0} orientation={`vertical`} mode={`selection`}>
                <Step title={`One`} onClick={onClick} />
                <Step title={`Two`} />
            </Steps>
        );
        const button = screen.getByRole(`button`);
        expect(button.tagName).toBe(`BUTTON`);
        fireEvent.click(button);
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it(`exposes the loading state to screen readers via a labelled progressbar`, () => {
        const { rerender } = render(
            <Steps current={0}>
                <Step title={`Upload`} loading loadingLabel={`Uploading`} />
                <Step title={`Done`} />
            </Steps>
        );
        // The visible (non-aria-hidden) wrapper carries the progressbar role
        // and an accessible name, so an SR announces the in-flight step.
        const indeterminate = screen.getByRole(`progressbar`);
        expect(indeterminate).toHaveAccessibleName(`Uploading`);
        // Indeterminate → no value announced.
        expect(indeterminate).not.toHaveAttribute(`aria-valuenow`);

        rerender(
            <Steps current={0}>
                <Step title={`Upload`} loading={60} />
                <Step title={`Done`} />
            </Steps>
        );
        const determinate = screen.getByRole(`progressbar`);
        // Default label when none is supplied.
        expect(determinate).toHaveAccessibleName(`Loading`);
        expect(determinate).toHaveAttribute(`aria-valuenow`, `60`);
    });

    it(`gives long titles overflow handling so they cannot inflate the row`, () => {
        render(
            <Steps current={0}>
                <Step
                    title={`Supercalifragilisticexpialidocioussupercalifragilistic`}
                    description={`Averyunbreakablewordthatwouldotherwiseblowoutthecolumnwidth`}
                />
                <Step title={`Done`} />
            </Steps>
        );
        const [first] = screen.getAllByRole(`listitem`);
        // The <li> can shrink below its content's intrinsic width.
        expect(first!.className).toMatch(/min-w-0/);
        // Title and description wrap unbreakable words instead of overflowing.
        const title = screen.getByText(
            `Supercalifragilisticexpialidocioussupercalifragilistic`
        );
        const description = screen.getByText(
            `Averyunbreakablewordthatwouldotherwiseblowoutthecolumnwidth`
        );
        expect(title.className).toMatch(/break-words/);
        expect(description.className).toMatch(/break-words/);
    });

    it(`warns in development when a non-Step element is passed as a child`, () => {
        const spy = vi.spyOn(console, `warn`).mockImplementation(() => undefined);
        const Wrapper = ({ title }: { title: string }) => (
            <Step title={title} />
        );
        render(
            <Steps current={0}>
                <Wrapper title={`Wrapped`} />
                <Step title={`Direct`} />
            </Steps>
        );
        expect(spy).toHaveBeenCalledWith(
            expect.stringContaining(`only supports direct <Step> children`)
        );
        spy.mockRestore();
    });
});
