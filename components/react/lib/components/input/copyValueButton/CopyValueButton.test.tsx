import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CopyValueButton from "./CopyValueButton";

const toastSuccess = vi.fn();
vi.mock(`sonner`, () => ({
    toast: {
        success: (...args: unknown[]) => toastSuccess(...args)
    }
}));

describe(`CopyValueButton`, () => {
    let writeText: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        writeText = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, `clipboard`, {
            configurable: true,
            value: { writeText }
        });
        toastSuccess.mockClear();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it(`renders the label when one is provided`, () => {
        render(<CopyValueButton value={`hello`} label={`Copy hello`} />);
        expect(screen.getByText(`Copy hello`)).toBeInTheDocument();
    });

    it(`omits the visible label when none is provided`, () => {
        const { container } = render(<CopyValueButton value={`hello`} />);
        // The only span left is the visually-hidden live region; there is no
        // visible label span.
        expect(container.querySelector(`span:not(.sr-only)`)).toBeNull();
    });

    it(`is a real button reachable and named for assistive tech`, () => {
        // A11Y: icon-only usage must still expose an accessible name and be a
        // keyboard-operable <button>, not a bare clickable <div>.
        render(<CopyValueButton value={`hello`} />);
        const button = screen.getByRole(`button`, { name: `Copy` });
        expect(button.tagName).toBe(`BUTTON`);
    });

    it(`uses the visible label as the accessible name when provided`, () => {
        render(<CopyValueButton value={`hello`} label={`Copy hello`} />);
        expect(
            screen.getByRole(`button`, { name: `Copy hello` })
        ).toBeInTheDocument();
    });

    it(`announces the copied state via a live region`, async () => {
        const { container } = render(
            <CopyValueButton value={`hello`} copiedLabel={`Copied!`} />
        );
        const status = container.querySelector(`[role="status"]`) as HTMLElement;
        expect(status).toHaveTextContent(``);
        (container.querySelector(`.CopyValueButton`) as HTMLElement).click();
        await waitFor(() => expect(status).toHaveTextContent(`Copied!`));
    });

    it(`writes the value to the clipboard on click`, async () => {
        const { container } = render(<CopyValueButton value={`hello`} label={`Copy`} />);
        const root = container.querySelector(`.CopyValueButton`) as HTMLElement;
        root.click();
        await waitFor(() => expect(writeText).toHaveBeenCalledWith(`hello`));
    });

    it(`shows the copied title for ~1.5s after a copy`, async () => {
        vi.useFakeTimers();
        const { container } = render(
            <CopyValueButton
                value={`hello`}
                label={`Copy`}
                title={`Click to copy`}
                copiedLabel={`Copied!`}
            />
        );
        const root = container.querySelector(`.CopyValueButton`) as HTMLElement;

        expect(root).toHaveAttribute(`title`, `Click to copy`);

        root.click();
        await vi.waitFor(() => expect(root).toHaveAttribute(`title`, `Copied!`));

        vi.advanceTimersByTime(1500);
        await vi.waitFor(() => expect(root).toHaveAttribute(`title`, `Click to copy`));
    });

    it(`fires a toast when toastOnCopy is true`, async () => {
        const { container } = render(
            <CopyValueButton value={`hello`} label={`Copy`} toastOnCopy />
        );
        const root = container.querySelector(`.CopyValueButton`) as HTMLElement;
        root.click();
        await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith(`Copied`));
    });

    it(`uses the provided string as the toast message`, async () => {
        const { container } = render(
            <CopyValueButton
                value={`hello`}
                label={`Copy`}
                toastOnCopy={`Token copied`}
            />
        );
        const root = container.querySelector(`.CopyValueButton`) as HTMLElement;
        root.click();
        await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith(`Token copied`));
    });

    it(`does not fire a toast when toastOnCopy is omitted`, async () => {
        const { container } = render(<CopyValueButton value={`hello`} label={`Copy`} />);
        const root = container.querySelector(`.CopyValueButton`) as HTMLElement;
        root.click();
        await waitFor(() => expect(writeText).toHaveBeenCalled());
        expect(toastSuccess).not.toHaveBeenCalled();
    });
});
