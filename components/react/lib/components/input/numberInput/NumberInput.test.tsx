import "@testing-library/jest-dom/vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import NumberInput from "./NumberInput";

const Controlled = ({
    initial = null,
    ...rest
}: { initial?: number | null } & Omit<React.ComponentProps<typeof NumberInput>, `value` | `onChange`>) => {
    const [v, setV] = useState<number | null>(initial);
    return <NumberInput value={v} onChange={setV} {...rest} />;
};

describe(`NumberInput`, () => {
    it(`renders an input with the controlled value`, () => {
        render(<NumberInput value={42} onChange={() => undefined} ariaLabel={`x`} />);
        expect(screen.getByRole(`spinbutton`, { name: `x` })).toHaveValue(`42`);
    });

    it(`renders empty when value is null`, () => {
        render(<NumberInput value={null} onChange={() => undefined} ariaLabel={`x`} />);
        expect(screen.getByRole(`spinbutton`, { name: `x` })).toHaveValue(``);
    });

    it(`fires onChange with null when the user clears the field`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(<NumberInput value={42} onChange={onChange} ariaLabel={`x`} />);
        const input = screen.getByRole(`spinbutton`, { name: `x` });
        await user.clear(input);
        expect(onChange).toHaveBeenCalledWith(null);
    });

    it(`bumps by step when the + button is clicked`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(<NumberInput value={5} onChange={onChange} step={2} ariaLabel={`x`} />);
        const buttons = screen.getAllByRole(`button`, { hidden: true });
        await user.click(buttons[1]!); // second button = "+"
        expect(onChange).toHaveBeenCalledWith(7);
    });

    it(`bumps by -step when the − button is clicked`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(<NumberInput value={5} onChange={onChange} step={2} ariaLabel={`x`} />);
        const buttons = screen.getAllByRole(`button`, { hidden: true });
        await user.click(buttons[0]!);
        expect(onChange).toHaveBeenCalledWith(3);
    });

    it(`clamps to min on −`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(<NumberInput value={3} onChange={onChange} min={0} step={5} ariaLabel={`x`} />);
        const buttons = screen.getAllByRole(`button`, { hidden: true });
        await user.click(buttons[0]!);
        expect(onChange).toHaveBeenCalledWith(0);
    });

    it(`clamps to max on +`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(<NumberInput value={8} onChange={onChange} max={10} step={5} ariaLabel={`x`} />);
        const buttons = screen.getAllByRole(`button`, { hidden: true });
        await user.click(buttons[1]!);
        expect(onChange).toHaveBeenCalledWith(10);
    });

    it(`clamps an out-of-range typed value on blur`, async () => {
        const user = userEvent.setup();
        const Wrapper = () => {
            const [v, setV] = useState<number | null>(5);
            return (
                <NumberInput
                    value={v}
                    onChange={setV}
                    min={0}
                    max={10}
                    ariaLabel={`x`}
                />
            );
        };
        render(<Wrapper />);
        const input = screen.getByRole(`spinbutton`, { name: `x` }) as HTMLInputElement;
        await user.clear(input);
        await user.type(input, `999`);
        await user.tab();
        // After blur the controlled value is clamped to max=10; the input
        // reflects the parent state.
        expect(input.value).toBe(`10`);
    });

    it(`hideStepper drops the +/- buttons`, () => {
        render(<Controlled ariaLabel={`x`} hideStepper />);
        const buttons = screen.queryAllByRole(`button`, { hidden: true });
        expect(buttons.length).toBe(0);
    });

    it(`lets the user type a negative number`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        const Wrapper = () => {
            const [v, setV] = useState<number | null>(null);
            return (
                <NumberInput
                    value={v}
                    onChange={(n) => {
                        onChange(n);
                        setV(n);
                    }}
                    ariaLabel={`x`}
                />
            );
        };
        render(<Wrapper />);
        const input = screen.getByRole(`spinbutton`, { name: `x` });
        // Typing the leading "-" must survive (a value-derived input would
        // snap it away because parseInt("-") is NaN).
        await user.type(input, `-5`);
        expect(input).toHaveValue(`-5`);
        expect(onChange).toHaveBeenLastCalledWith(-5);
        await user.tab();
        expect(input).toHaveValue(`-5`);
    });

    it(`steps up by step on ArrowUp (keyboard parity with the + stepper)`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(<NumberInput value={5} onChange={onChange} step={2} ariaLabel={`x`} />);
        const input = screen.getByRole(`spinbutton`, { name: `x` });
        act(() => input.focus());
        await user.keyboard(`{ArrowUp}`);
        expect(onChange).toHaveBeenLastCalledWith(7);
    });

    it(`steps down by step on ArrowDown`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(<NumberInput value={5} onChange={onChange} step={2} ariaLabel={`x`} />);
        const input = screen.getByRole(`spinbutton`, { name: `x` });
        act(() => input.focus());
        await user.keyboard(`{ArrowDown}`);
        expect(onChange).toHaveBeenLastCalledWith(3);
    });

    it(`ArrowUp with Shift steps by 10x`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(<NumberInput value={0} onChange={onChange} step={2} ariaLabel={`x`} />);
        const input = screen.getByRole(`spinbutton`, { name: `x` });
        act(() => input.focus());
        await user.keyboard(`{Shift>}{ArrowUp}{/Shift}`);
        expect(onChange).toHaveBeenLastCalledWith(20);
    });

    it(`ArrowUp respects max clamping`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(<NumberInput value={9} onChange={onChange} step={5} max={10} ariaLabel={`x`} />);
        const input = screen.getByRole(`spinbutton`, { name: `x` });
        act(() => input.focus());
        await user.keyboard(`{ArrowUp}`);
        expect(onChange).toHaveBeenLastCalledWith(10);
    });

    it(`exposes spinbutton role with aria-valuemin/max/now`, () => {
        render(<NumberInput value={5} onChange={() => undefined} min={0} max={10} ariaLabel={`x`} />);
        const input = screen.getByRole(`spinbutton`, { name: `x` });
        expect(input).toHaveAttribute(`aria-valuemin`, `0`);
        expect(input).toHaveAttribute(`aria-valuemax`, `10`);
        expect(input).toHaveAttribute(`aria-valuenow`, `5`);
    });

    it(`lets the user type a decimal when integerOnly is false`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        const Wrapper = () => {
            const [v, setV] = useState<number | null>(null);
            return (
                <NumberInput
                    value={v}
                    onChange={(n) => {
                        onChange(n);
                        setV(n);
                    }}
                    integerOnly={false}
                    ariaLabel={`x`}
                />
            );
        };
        render(<Wrapper />);
        const input = screen.getByRole(`spinbutton`, { name: `x` });
        // Regression: "1.5" used to collapse into raw "15" => onChange(15).
        await user.type(input, `1.5`);
        expect(input).toHaveValue(`1.5`);
        expect(onChange).toHaveBeenLastCalledWith(1.5);
        await user.tab();
        expect(input).toHaveValue(`1.5`);
    });
});
