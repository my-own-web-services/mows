import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SliderField } from "./SliderField";

const value = () => screen.getByTestId(`slider-field-value`);

describe(`SliderField`, () => {
    it(`renders the label and the formatted value`, () => {
        render(
            <SliderField label={`Exposure`} value={0.3} onChange={() => undefined} min={-1} max={1} step={0.01} format={(v) => v.toFixed(2)} />
        );
        expect(screen.getByText(`Exposure`)).toBeInTheDocument();
        expect(value()).toHaveTextContent(`0.30`);
    });

    it(`scrubs the value when dragging horizontally over the value field`, () => {
        const onChange = vi.fn();
        render(<SliderField value={0} onChange={onChange} min={-1} max={1} step={0.01} scrubStep={0.01} />);
        const el = value();
        fireEvent.pointerDown(el, { button: 0, clientX: 100, pointerId: 1 });
        // A real drag keeps the primary button pressed (`buttons: 1`); the
        // component ignores buttonless moves to avoid stale-scrub hover drift.
        fireEvent.pointerMove(el, { buttons: 1, clientX: 130, pointerId: 1 }); // +30px → +0.30
        fireEvent.pointerUp(el, { clientX: 130, pointerId: 1 });
        expect(onChange).toHaveBeenLastCalledWith(0.3);
    });

    it(`enters edit mode on a click (no drag) and commits a typed value on Enter`, () => {
        const onChange = vi.fn();
        render(<SliderField value={0} onChange={onChange} min={-1} max={1} step={0.01} />);
        const el = value();
        fireEvent.pointerDown(el, { button: 0, clientX: 100, pointerId: 1 });
        fireEvent.pointerUp(el, { clientX: 100, pointerId: 1 }); // no movement → edit
        const input = screen.getByRole(`textbox`);
        fireEvent.change(input, { target: { value: `0.5` } });
        fireEvent.keyDown(input, { key: `Enter` });
        expect(onChange).toHaveBeenCalledWith(0.5);
    });

    it(`double-clicking the value resets to resetValue`, () => {
        const onChange = vi.fn();
        render(<SliderField value={0.8} onChange={onChange} min={-1} max={1} step={0.01} resetValue={0} />);
        fireEvent.doubleClick(value());
        expect(onChange).toHaveBeenCalledWith(0);
    });

    it(`clamps and quantizes a typed value out of range`, () => {
        const onChange = vi.fn();
        render(<SliderField value={0} onChange={onChange} min={-1} max={1} step={0.01} />);
        fireEvent.pointerDown(value(), { button: 0, clientX: 100, pointerId: 1 });
        fireEvent.pointerUp(value(), { clientX: 100, pointerId: 1 });
        const input = screen.getByRole(`textbox`);
        fireEvent.change(input, { target: { value: `5` } }); // above max 1
        fireEvent.keyDown(input, { key: `Enter` });
        expect(onChange).toHaveBeenCalledWith(1);
    });

    it(`stops scrubbing after pointercancel (no value change on a later hover)`, () => {
        const onChange = vi.fn();
        render(<SliderField value={0} onChange={onChange} min={-1} max={1} step={0.01} scrubStep={0.01} />);
        const el = value();
        fireEvent.pointerDown(el, { button: 0, clientX: 100, pointerId: 1 });
        fireEvent.pointerMove(el, { buttons: 1, clientX: 110, pointerId: 1 }); // real drag
        onChange.mockClear();
        // Gesture aborts via pointercancel — no pointerup follows.
        fireEvent.pointerCancel(el, { clientX: 110, pointerId: 1 });
        // A later buttonless hover-move must NOT scrub the value.
        fireEvent.pointerMove(el, { buttons: 0, clientX: 200, pointerId: 1 });
        expect(onChange).not.toHaveBeenCalled();
    });

    it(`ignores buttonless pointermove (stale scrub ref after a lost pointerup)`, () => {
        const onChange = vi.fn();
        render(<SliderField value={0} onChange={onChange} min={-1} max={1} step={0.01} scrubStep={0.01} />);
        const el = value();
        fireEvent.pointerDown(el, { button: 0, clientX: 100, pointerId: 1 });
        // A buttonless move (primary button already released elsewhere) must be
        // treated as a stale gesture and not emit a value.
        fireEvent.pointerMove(el, { buttons: 0, clientX: 300, pointerId: 1 });
        expect(onChange).not.toHaveBeenCalled();
    });
});
