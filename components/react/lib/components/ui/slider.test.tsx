import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Slider } from "./slider";

describe(`Slider`, () => {
    it(`renders a single thumb by default`, () => {
        render(<Slider />);
        const thumbs = screen.getAllByRole(`slider`);
        expect(thumbs).toHaveLength(1);
    });

    it(`renders one thumb per entry in defaultValue`, () => {
        render(<Slider defaultValue={[20, 80]} />);
        expect(screen.getAllByRole(`slider`)).toHaveLength(2);
    });

    it(`renders one thumb per entry in controlled value`, () => {
        render(<Slider value={[10, 40, 70]} onValueChange={() => undefined} />);
        expect(screen.getAllByRole(`slider`)).toHaveLength(3);
    });

    it(`forwards min / max to the underlying slider`, () => {
        render(<Slider min={50} max={200} defaultValue={[120]} />);
        const thumb = screen.getByRole(`slider`);
        expect(thumb).toHaveAttribute(`aria-valuemin`, `50`);
        expect(thumb).toHaveAttribute(`aria-valuemax`, `200`);
        expect(thumb).toHaveAttribute(`aria-valuenow`, `120`);
    });

    it(`uses 0-100 as the default range`, () => {
        render(<Slider defaultValue={[10]} />);
        const thumb = screen.getByRole(`slider`);
        expect(thumb).toHaveAttribute(`aria-valuemin`, `0`);
        expect(thumb).toHaveAttribute(`aria-valuemax`, `100`);
    });

    it(`disabled forwards onto the thumbs`, () => {
        render(<Slider disabled defaultValue={[10, 90]} />);
        const thumbs = screen.getAllByRole(`slider`);
        for (const t of thumbs) expect(t).toHaveAttribute(`data-disabled`);
    });

    it(`merges a custom className with the base classes`, () => {
        const { container } = render(<Slider className={`my-cls`} />);
        const root = container.firstChild as HTMLElement;
        expect(root.className).toMatch(/my-cls/);
        expect(root.className).toMatch(/relative/);
    });

    it(`gives the Root a 44px-tall touch/pointer hit row (min-h-11) without changing the track visuals`, () => {
        // WCAG 2.5.5: the whole Root is the Radix hit surface, so a 44px min
        // height widens the grab area (the touch-centric imageEditor sliders)
        // while the track stays 1.5 tall and centred via items-center.
        const { container } = render(<Slider />);
        const root = container.firstChild as HTMLElement;
        expect(root.className).toMatch(/\bmin-h-11\b/);
        expect(root.className).toMatch(/\bitems-center\b/);
    });

    it(`insets the track by half the thumb width on each side so the thumb fully covers the rail at the extremes`, () => {
        // The thumb's traversal context is the Root's padding box, which is
        // unaffected by horizontal padding (no border). The Track is a flex
        // child living in the content box, so `px-2` (= half the 16px thumb
        // width) shrinks the visible rail without changing thumb positioning.
        // Result: at min/max the thumb's center lands on the rail's end, so
        // the thumb completely covers the rail's rounded cap.
        const { container } = render(<Slider />);
        const root = container.firstChild as HTMLElement;
        expect(root.className).toMatch(/\bpx-2\b/);
    });

    describe(`double-click reset`, () => {
        it(`resets to resetValue on double-click`, () => {
            const onValueChange = vi.fn();
            const { container } = render(
                <Slider value={[80]} resetValue={[0]} onValueChange={onValueChange} />
            );
            fireEvent.doubleClick(container.firstChild as HTMLElement);
            expect(onValueChange).toHaveBeenCalledWith([0]);
        });

        it(`falls back to defaultValue when resetValue is omitted`, () => {
            const onValueChange = vi.fn();
            const { container } = render(
                <Slider value={[80]} defaultValue={[25]} onValueChange={onValueChange} />
            );
            fireEvent.doubleClick(container.firstChild as HTMLElement);
            expect(onValueChange).toHaveBeenCalledWith([25]);
        });

        it(`normalises a scalar resetValue to an array`, () => {
            const onValueChange = vi.fn();
            const { container } = render(
                <Slider value={[80]} resetValue={0} onValueChange={onValueChange} />
            );
            fireEvent.doubleClick(container.firstChild as HTMLElement);
            expect(onValueChange).toHaveBeenCalledWith([0]);
        });

        it(`does nothing when neither resetValue nor defaultValue is set`, () => {
            const onValueChange = vi.fn();
            const { container } = render(<Slider value={[80]} onValueChange={onValueChange} />);
            fireEvent.doubleClick(container.firstChild as HTMLElement);
            expect(onValueChange).not.toHaveBeenCalled();
        });

        it(`does not reset on double-click while disabled`, () => {
            const onValueChange = vi.fn();
            const { container } = render(
                <Slider disabled value={[80]} resetValue={[0]} onValueChange={onValueChange} />
            );
            fireEvent.doubleClick(container.firstChild as HTMLElement);
            expect(onValueChange).not.toHaveBeenCalled();
        });
    });

    describe(`keyboard reset`, () => {
        it(`resets to resetValue on Delete`, () => {
            const onValueChange = vi.fn();
            const { container } = render(
                <Slider value={[80]} resetValue={[0]} onValueChange={onValueChange} />
            );
            fireEvent.keyDown(container.firstChild as HTMLElement, { key: `Delete` });
            expect(onValueChange).toHaveBeenCalledWith([0]);
        });

        it(`resets to resetValue on Backspace`, () => {
            const onValueChange = vi.fn();
            const { container } = render(
                <Slider value={[80]} resetValue={[0]} onValueChange={onValueChange} />
            );
            fireEvent.keyDown(container.firstChild as HTMLElement, { key: `Backspace` });
            expect(onValueChange).toHaveBeenCalledWith([0]);
        });

        it(`falls back to defaultValue when resetValue is omitted`, () => {
            const onValueChange = vi.fn();
            const { container } = render(
                <Slider value={[80]} defaultValue={[25]} onValueChange={onValueChange} />
            );
            fireEvent.keyDown(container.firstChild as HTMLElement, { key: `Delete` });
            expect(onValueChange).toHaveBeenCalledWith([25]);
        });

        it(`does not reset on Delete while disabled`, () => {
            const onValueChange = vi.fn();
            const { container } = render(
                <Slider disabled value={[80]} resetValue={[0]} onValueChange={onValueChange} />
            );
            fireEvent.keyDown(container.firstChild as HTMLElement, { key: `Delete` });
            expect(onValueChange).not.toHaveBeenCalled();
        });

        it(`ignores unrelated keys`, () => {
            const onValueChange = vi.fn();
            const { container } = render(
                <Slider value={[80]} resetValue={[0]} onValueChange={onValueChange} />
            );
            fireEvent.keyDown(container.firstChild as HTMLElement, { key: `a` });
            expect(onValueChange).not.toHaveBeenCalled();
        });
    });

    describe(`accessible name`, () => {
        it(`names the single thumb via aria-label (the role="slider" element itself)`, () => {
            render(<Slider defaultValue={[10]} aria-label={`Volume`} />);
            expect(screen.getByRole(`slider`)).toHaveAttribute(`aria-label`, `Volume`);
        });

        it(`forwards aria-labelledby onto the single thumb`, () => {
            render(
                <>
                    <span id={`vol-label`}>Volume</span>
                    <Slider defaultValue={[10]} aria-labelledby={`vol-label`} />
                </>
            );
            expect(screen.getByRole(`slider`)).toHaveAttribute(
                `aria-labelledby`,
                `vol-label`
            );
        });

        it(`names each range thumb from thumbLabels instead of Radix's English fallback`, () => {
            render(<Slider defaultValue={[20, 80]} thumbLabels={[`Von`, `Bis`]} />);
            const thumbs = screen.getAllByRole(`slider`);
            expect(thumbs[0]).toHaveAttribute(`aria-label`, `Von`);
            expect(thumbs[1]).toHaveAttribute(`aria-label`, `Bis`);
        });

        it(`marks the disabled slider with data-disabled and a dimmed cursor affordance`, () => {
            const { container } = render(<Slider disabled defaultValue={[10]} />);
            const root = container.firstChild as HTMLElement;
            expect(root).toHaveAttribute(`data-disabled`);
            expect(root.className).toMatch(/data-\[disabled\]:opacity-50/);
            expect(root.className).toMatch(/data-\[disabled\]:cursor-not-allowed/);
        });
    });
});
