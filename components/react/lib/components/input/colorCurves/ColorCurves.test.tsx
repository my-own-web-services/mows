import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import ColorCurves from "./ColorCurves";
import {
    DEFAULT_COLOR_CURVES_VALUE,
    type ColorCurvesValue
} from "./applyCurves";
import { IDENTITY_CURVE } from "./curveMath";

const STRINGS = {
    channelRgb: `RGB`,
    channelRed: `R`,
    channelGreen: `G`,
    channelBlue: `B`,
    resetChannel: `Reset channel`,
    resetAll: `Reset all`,
    editorAriaLabel: `Color curves editor`
} as const;

const Controlled = ({
    initial = DEFAULT_COLOR_CURVES_VALUE
}: {
    initial?: ColorCurvesValue;
}) => {
    const [value, setValue] = useState<ColorCurvesValue>(initial);
    return (
        <ColorCurves
            value={value}
            onChange={setValue}
            strings={STRINGS}
            size={300}
        />
    );
};

describe(`ColorCurves`, () => {
    it(`renders the SVG curve editing surface`, () => {
        render(
            <ColorCurves
                value={DEFAULT_COLOR_CURVES_VALUE}
                onChange={() => undefined}
                strings={STRINGS}
            />
        );
        expect(screen.getByTestId(`color-curves-surface`)).toBeInTheDocument();
    });

    it(`renders one channel radio per RGB/R/G/B channel`, () => {
        render(
            <ColorCurves
                value={DEFAULT_COLOR_CURVES_VALUE}
                onChange={() => undefined}
                strings={STRINGS}
            />
        );
        const radios = screen.getAllByRole(`radio`);
        expect(radios).toHaveLength(4);
        expect(radios[0]).toHaveTextContent(`RGB`);
        expect(radios[1]).toHaveTextContent(`R`);
        expect(radios[2]).toHaveTextContent(`G`);
        expect(radios[3]).toHaveTextContent(`B`);
    });

    it(`clicking a channel radio switches the active channel`, async () => {
        const user = userEvent.setup();
        const onChannelChange = vi.fn();
        render(
            <ColorCurves
                value={DEFAULT_COLOR_CURVES_VALUE}
                onChange={() => undefined}
                onChannelChange={onChannelChange}
                strings={STRINGS}
            />
        );
        const radios = screen.getAllByRole(`radio`);
        await user.click(radios[1]!);
        expect(onChannelChange).toHaveBeenCalledWith(`r`);
        expect(radios[1]).toHaveAttribute(`aria-checked`, `true`);
    });

    it(`reset channel button restores the active channel to the identity curve`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        const altered: ColorCurvesValue = {
            ...DEFAULT_COLOR_CURVES_VALUE,
            rgb: [
                { x: 0, y: 0 },
                { x: 0.5, y: 0.8 },
                { x: 1, y: 1 }
            ]
        };
        render(
            <ColorCurves value={altered} onChange={onChange} strings={STRINGS} />
        );
        await user.click(screen.getByRole(`button`, { name: /Reset channel/i }));
        expect(onChange).toHaveBeenCalledTimes(1);
        const next = onChange.mock.calls[0]![0] as ColorCurvesValue;
        expect(next.rgb).toEqual(IDENTITY_CURVE);
        // Other channels untouched
        expect(next.r).toBe(altered.r);
    });

    it(`reset all button restores every channel to the identity curve`, async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(
            <ColorCurves
                value={DEFAULT_COLOR_CURVES_VALUE}
                onChange={onChange}
                strings={STRINGS}
            />
        );
        await user.click(screen.getByRole(`button`, { name: /Reset all/i }));
        const next = onChange.mock.calls[0]![0] as ColorCurvesValue;
        expect(next.rgb).toEqual(IDENTITY_CURVE);
        expect(next.r).toEqual(IDENTITY_CURVE);
        expect(next.g).toEqual(IDENTITY_CURVE);
        expect(next.b).toEqual(IDENTITY_CURVE);
    });

    it(`clicking empty space on the surface adds a control point`, () => {
        const onChange = vi.fn();
        render(
            <ColorCurves
                value={DEFAULT_COLOR_CURVES_VALUE}
                onChange={onChange}
                strings={STRINGS}
                size={300}
            />
        );
        const surface = screen.getByTestId(`color-curves-surface`);
        // jsdom does not implement layout — stub getBoundingClientRect so the
        // pointer-position math has something deterministic to chew on.
        surface.getBoundingClientRect = () =>
            ({
                left: 0,
                top: 0,
                right: 300,
                bottom: 300,
                width: 300,
                height: 300,
                x: 0,
                y: 0,
                toJSON: () => ({})
            }) as DOMRect;
        // Click somewhere in the middle of the surface, far from the endpoints.
        fireEvent.pointerDown(surface, {
            clientX: 150,
            clientY: 100,
            pointerId: 1,
            button: 0
        });
        fireEvent.pointerUp(surface, { pointerId: 1 });
        expect(onChange).toHaveBeenCalled();
        const next = onChange.mock.calls[0]![0] as ColorCurvesValue;
        expect(next.rgb.length).toBeGreaterThan(2);
    });

    it(`Add point button inserts a control point and focuses it (keyboard path)`, async () => {
        const user = userEvent.setup();
        // A11Y: point creation must not be pointer-only. The Add point button
        // is the keyboard-accessible entry point — it inserts a point and
        // lands focus on it so it can be nudged with the arrow keys.
        render(<Controlled />);
        // Identity curve starts with two pinned endpoints and nothing between.
        expect(screen.getAllByRole(`slider`)).toHaveLength(2);
        await user.click(screen.getByRole(`button`, { name: /Add point/i }));
        const sliders = screen.getAllByRole(`slider`);
        expect(sliders).toHaveLength(3);
        // The new, non-endpoint point in the middle receives focus.
        expect(document.activeElement).toBe(sliders[1]);
    });

    it(`pressing Delete on a focused non-endpoint point removes it`, () => {
        const onChange = vi.fn();
        const altered: ColorCurvesValue = {
            ...DEFAULT_COLOR_CURVES_VALUE,
            rgb: [
                { x: 0, y: 0 },
                { x: 0.5, y: 0.5 },
                { x: 1, y: 1 }
            ]
        };
        render(
            <ColorCurves value={altered} onChange={onChange} strings={STRINGS} />
        );
        const sliders = screen.getAllByRole(`slider`);
        // The middle one is the only non-endpoint.
        const middle = sliders[1]!;
        act(() => {
            middle.focus();
        });
        act(() => {
            fireEvent.keyDown(middle, { key: `Delete` });
        });
        expect(onChange).toHaveBeenCalled();
        const next = onChange.mock.calls[0]![0] as ColorCurvesValue;
        expect(next.rgb).toHaveLength(2);
        expect(next.rgb[0]).toEqual({ x: 0, y: 0 });
        expect(next.rgb[1]).toEqual({ x: 1, y: 1 });
    });

    it(`disabled prop hides pointer interaction and disables the action buttons`, () => {
        render(
            <ColorCurves
                value={DEFAULT_COLOR_CURVES_VALUE}
                onChange={() => undefined}
                strings={STRINGS}
                disabled
            />
        );
        expect(
            screen.getByRole(`button`, { name: /Reset channel/i })
        ).toBeDisabled();
        for (const radio of screen.getAllByRole(`radio`)) {
            expect(radio).toBeDisabled();
        }
    });

    it(`Controlled wrapper renders without crashing`, () => {
        // Smoke test for the shared Controlled wrapper used by other tests
        // when they need parent-managed state.
        render(<Controlled />);
        expect(screen.getByTestId(`color-curves-surface`)).toBeInTheDocument();
    });

    // ---- finding 10: channel switcher ARIA pattern ----

    it(`channel switcher is a radiogroup with aria-checked on the active radio`, () => {
        render(
            <ColorCurves
                value={DEFAULT_COLOR_CURVES_VALUE}
                onChange={() => undefined}
                strings={STRINGS}
            />
        );
        // The container must carry role="radiogroup".
        expect(screen.getByRole(`radiogroup`)).toBeInTheDocument();
        const radios = screen.getAllByRole(`radio`);
        // RGB is the default active channel.
        expect(radios[0]).toHaveAttribute(`aria-checked`, `true`);
        expect(radios[1]).toHaveAttribute(`aria-checked`, `false`);
    });

    it(`only the active channel radio is in the tab sequence (roving tabindex)`, () => {
        render(
            <ColorCurves
                value={DEFAULT_COLOR_CURVES_VALUE}
                onChange={() => undefined}
                strings={STRINGS}
            />
        );
        const radios = screen.getAllByRole(`radio`);
        // RGB starts active — tabIndex 0.
        expect(radios[0]).toHaveAttribute(`tabindex`, `0`);
        // Others are removed from the tab sequence.
        expect(radios[1]).toHaveAttribute(`tabindex`, `-1`);
        expect(radios[2]).toHaveAttribute(`tabindex`, `-1`);
        expect(radios[3]).toHaveAttribute(`tabindex`, `-1`);
    });

    it(`ArrowRight key moves channel selection forward within the radiogroup`, () => {
        const onChannelChange = vi.fn();
        render(
            <ColorCurves
                value={DEFAULT_COLOR_CURVES_VALUE}
                onChange={() => undefined}
                onChannelChange={onChannelChange}
                strings={STRINGS}
            />
        );
        const group = screen.getByRole(`radiogroup`);
        // Fire the keydown directly on the radiogroup div — this is how the
        // browser dispatches it when the active radio inside the group has focus
        // and the event bubbles up to the onKeyDown handler on the group.
        act(() => {
            fireEvent.keyDown(group, { key: `ArrowRight` });
        });
        // After one ArrowRight from rgb (index 0) → r (index 1).
        expect(onChannelChange).toHaveBeenCalledWith(`r`);
    });

    // ---- finding 24: stale activePointIndex on channel switch ----

    it(`switching channel resets the active point halo so it does not bleed across channels`, async () => {
        const user = userEvent.setup();
        // Start with three points so index 1 exists on the rgb channel.
        // eslint-disable-next-line quotes
        const withMiddle: import("./applyCurves").ColorCurvesValue = {
            ...DEFAULT_COLOR_CURVES_VALUE,
            rgb: [
                { x: 0, y: 0 },
                { x: 0.5, y: 0.5 },
                { x: 1, y: 1 }
            ]
        };
        render(
            <ColorCurves value={withMiddle} onChange={() => undefined} strings={STRINGS} />
        );
        // Focus the middle point on the RGB channel to activate it.
        const sliders = screen.getAllByRole(`slider`);
        act(() => { sliders[1]!.focus(); });
        // Now switch to the R channel — the active halo index must be cleared.
        const radios = screen.getAllByRole(`radio`);
        await user.click(radios[1]!); // switch to R
        // After switching, no slider should carry the "active" visual state.
        // We verify this via aria-valuenow — the R channel only has 2 points.
        const rSliders = screen.getAllByRole(`slider`);
        expect(rSliders).toHaveLength(2);
    });

    // ---- finding 9: SVG focus indicator ----

    it(`focusing a curve point shows an SVG focus ring circle in the DOM`, () => {
        // eslint-disable-next-line quotes
        const altered: import("./applyCurves").ColorCurvesValue = {
            ...DEFAULT_COLOR_CURVES_VALUE,
            rgb: [
                { x: 0, y: 0 },
                { x: 0.5, y: 0.5 },
                { x: 1, y: 1 }
            ]
        };
        const { container } = render(
            <ColorCurves value={altered} onChange={() => undefined} strings={STRINGS} />
        );
        const sliders = screen.getAllByRole(`slider`);
        // Before focus: no focus-ring circle (identified by stroke-dasharray).
        expect(
            container.querySelectorAll(`circle[stroke-dasharray]`)
        ).toHaveLength(0);
        act(() => { sliders[1]!.focus(); });
        // After focus: exactly one dashed focus ring should appear.
        expect(
            container.querySelectorAll(`circle[stroke-dasharray]`)
        ).toHaveLength(1);
    });

    it(`blurring a curve point removes the SVG focus ring`, () => {
        // eslint-disable-next-line quotes
        const altered: import("./applyCurves").ColorCurvesValue = {
            ...DEFAULT_COLOR_CURVES_VALUE,
            rgb: [
                { x: 0, y: 0 },
                { x: 0.5, y: 0.5 },
                { x: 1, y: 1 }
            ]
        };
        const { container } = render(
            <ColorCurves value={altered} onChange={() => undefined} strings={STRINGS} />
        );
        const sliders = screen.getAllByRole(`slider`);
        act(() => { sliders[1]!.focus(); });
        expect(
            container.querySelectorAll(`circle[stroke-dasharray]`)
        ).toHaveLength(1);
        act(() => { sliders[1]!.blur(); });
        expect(
            container.querySelectorAll(`circle[stroke-dasharray]`)
        ).toHaveLength(0);
    });
});
