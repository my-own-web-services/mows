import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import LogView from "./LogView";

describe(`LogView`, () => {
    const sampleLines = [
        `worker 0 listening on :8080`,
        `127.0.0.1 - - "GET /healthz HTTP/1.1" 200 2`,
        `[error] connection refused: db.mows.local:5432`
    ];

    it(`renders every line`, () => {
        render(<LogView lines={sampleLines} />);
        for (const line of sampleLines) {
            expect(screen.getByText(line)).toBeInTheDocument();
        }
    });

    it(`shows the empty placeholder when there are no lines`, () => {
        render(<LogView lines={[]} placeholders={{ empty: `nothing here` }} />);
        expect(screen.getByText(`nothing here`)).toBeInTheDocument();
    });

    it(`filters lines by case-insensitive substring`, async () => {
        const user = userEvent.setup();
        render(<LogView lines={sampleLines} />);
        const search = screen.getByPlaceholderText(`Filter…`);

        await user.type(search, `ERROR`);
        expect(
            screen.getByText(`[error] connection refused: db.mows.local:5432`)
        ).toBeInTheDocument();
        expect(screen.queryByText(`worker 0 listening on :8080`)).not.toBeInTheDocument();
    });

    it(`shows the empty placeholder when the filter matches nothing`, async () => {
        const user = userEvent.setup();
        render(<LogView lines={sampleLines} placeholders={{ empty: `nothing` }} />);
        await user.type(screen.getByPlaceholderText(`Filter…`), `xxx-no-match-xxx`);
        expect(screen.getByText(`nothing`)).toBeInTheDocument();
    });

    it(`hides the clear button when onClear is omitted`, () => {
        render(<LogView lines={sampleLines} />);
        expect(screen.queryByRole(`button`, { name: `Clear log` })).not.toBeInTheDocument();
    });

    it(`invokes onClear when the clear button is clicked`, async () => {
        const onClear = vi.fn();
        const user = userEvent.setup();
        render(<LogView lines={sampleLines} onClear={onClear} />);
        await user.click(screen.getByRole(`button`, { name: `Clear log` }));
        expect(onClear).toHaveBeenCalledTimes(1);
    });

    it(`hides the toolbar when hideToolbar is set`, () => {
        render(<LogView lines={sampleLines} hideToolbar />);
        expect(screen.queryByPlaceholderText(`Filter…`)).not.toBeInTheDocument();
    });

    it(`keys rows by their original index so filtering out a leading line does not recreate the surviving rows`, async () => {
        const user = userEvent.setup();
        const lines = [`alpha noise`, `beta target`, `gamma noise`];
        render(<LogView lines={lines} />);

        // Capture the concrete <li> DOM node for the line we will keep.
        const beforeLi = screen.getByText(`beta target`).closest(`li`);
        expect(beforeLi).not.toBeNull();

        // Filter so the leading "alpha" line drops out. With filtered-index
        // keys, "beta target" would shift from index 1 to index 0 and React
        // would unmount + remount it (a brand-new DOM node). With stable
        // original-index keys the exact same node is preserved.
        await user.type(screen.getByPlaceholderText(`Filter…`), `target`);
        const afterLi = screen.getByText(`beta target`).closest(`li`);
        expect(afterLi).toBe(beforeLi);
    });

    it(`reflects updated lines when the prop changes`, () => {
        const { rerender } = render(<LogView lines={[`a`]} />);
        expect(screen.getByText(`a`)).toBeInTheDocument();
        rerender(<LogView lines={[`a`, `b`]} />);
        expect(screen.getByText(`b`)).toBeInTheDocument();
    });

    it(`exposes the output as a role="log" live region with a default accessible name`, () => {
        render(<LogView lines={sampleLines} />);
        const region = screen.getByRole(`log`);
        expect(region).toHaveAttribute(`aria-label`, `Log output`);
        // role="log" carries an implicit polite live region; we set it
        // explicitly so appended lines are announced without stealing focus.
        expect(region).toHaveAttribute(`aria-live`, `polite`);
    });

    it(`lets the log region accessible name be overridden via placeholders.label`, () => {
        render(<LogView lines={sampleLines} placeholders={{ label: `Build output` }} />);
        expect(screen.getByRole(`log`, { name: `Build output` })).toBeInTheDocument();
    });

    it(`gives the clear button an accessible name and hides the icon from AT`, () => {
        render(<LogView lines={sampleLines} onClear={() => undefined} />);
        const clear = screen.getByRole(`button`, { name: `Clear log` });
        // The lucide icon must not contribute to the accessible name.
        const icon = clear.querySelector(`svg`);
        expect(icon).not.toBeNull();
        expect(icon).toHaveAttribute(`aria-hidden`, `true`);
        // icon-sm is the square icon size (size-8) — not the text-button `sm`
        // padding (h-8 px-3 text-xs) that gave the icon-only control an
        // asymmetric hit area.
        expect(clear.className).toContain(`size-8`);
        expect(clear.className).not.toContain(`px-3`);
    });

    it(`uses placeholders.clear as the clear button accessible name`, () => {
        render(
            <LogView
                lines={sampleLines}
                onClear={() => undefined}
                placeholders={{ clear: `Empty log` }}
            />
        );
        expect(screen.getByRole(`button`, { name: `Empty log` })).toBeInTheDocument();
    });
});
