import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PersistentProgressBar from "./PersistentProgressBar";

describe(`PersistentProgressBar`, () => {
    it(`renders the played and buffered extents as inline-start anchored fills`, () => {
        const { container } = render(
            <PersistentProgressBar
                visible
                positionPercent={25}
                bufferedPercent={60}
                onRevealControls={() => undefined}
                label={`Show controls`}
            />
        );
        const played = container.querySelector(`[data-testid="persistent-progress-played"]`)!;
        const buffered = container.querySelector(
            `[data-testid="persistent-progress-buffered"]`
        )!;
        expect(played).toHaveStyle({ width: `25%` });
        expect(buffered).toHaveStyle({ width: `60%` });
        // Logical `inset-inline-start` anchoring (start-0) keeps the fills
        // mirrored under dir="rtl" — assert the class rather than a
        // physical `left` so the RTL contract is pinned here.
        expect(played.className).toContain(`start-0`);
        expect(buffered.className).toContain(`start-0`);
    });

    it(`clamps out-of-range percentages`, () => {
        const { container } = render(
            <PersistentProgressBar
                visible
                positionPercent={140}
                bufferedPercent={-5}
                onRevealControls={() => undefined}
                label={`Show controls`}
            />
        );
        const played = container.querySelector(`[data-testid="persistent-progress-played"]`)!;
        const buffered = container.querySelector(
            `[data-testid="persistent-progress-buffered"]`
        )!;
        expect(played).toHaveStyle({ width: `100%` });
        expect(buffered).toHaveStyle({ width: `0%` });
    });

    it(`hides from pointers and view when not visible`, () => {
        const { container } = render(
            <PersistentProgressBar
                visible={false}
                positionPercent={10}
                bufferedPercent={20}
                onRevealControls={() => undefined}
                label={`Show controls`}
            />
        );
        const shell = container.querySelector(`.VideoViewerPersistentProgress`)!;
        expect(shell.className).toContain(`opacity-0`);
        expect(shell.className).toContain(`pointer-events-none`);
    });

    it(`reveals the controls when tapped`, () => {
        const onRevealControls = vi.fn();
        render(
            <PersistentProgressBar
                visible
                positionPercent={10}
                bufferedPercent={20}
                onRevealControls={onRevealControls}
                label={`Show controls`}
            />
        );
        fireEvent.click(screen.getByRole(`button`, { name: `Show controls` }));
        expect(onRevealControls).toHaveBeenCalledTimes(1);
    });
});
