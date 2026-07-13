import "@testing-library/jest-dom/vitest";
import { type ColumnDef } from "@tanstack/react-table";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DataTable } from "./data-table";

interface Row {
    id: string;
    name: string;
}

const columns: ColumnDef<Row, unknown>[] = [
    { accessorKey: `id`, header: `ID` },
    { accessorKey: `name`, header: `Name` }
];

const data: Row[] = [
    { id: `1`, name: `Alice` },
    { id: `2`, name: `Bob` }
];

describe(`DataTable`, () => {
    it(`renders a row per data entry`, () => {
        render(<DataTable columns={columns} data={data} />);
        expect(screen.getByText(`Alice`)).toBeInTheDocument();
        expect(screen.getByText(`Bob`)).toBeInTheDocument();
    });

    it(`falls back to the translated empty-state text when no rows and no emptyText`, () => {
        render(<DataTable columns={columns} data={[]} />);
        // Provider-free fallback is the English default "No rows".
        expect(screen.getByText(`No rows`)).toBeInTheDocument();
    });

    it(`prefers a caller-supplied emptyText over the default`, () => {
        render(<DataTable columns={columns} data={[]} emptyText={`Nothing here`} />);
        expect(screen.getByText(`Nothing here`)).toBeInTheDocument();
    });

    it(`does not force an inline width on headers when column sizing is not configured`, () => {
        render(<DataTable columns={columns} data={data} />);
        for (const header of screen.getAllByRole(`columnheader`)) {
            expect(header.style.width).toBe(``);
        }
    });

    it(`pins inline widths once any column declares an explicit size`, () => {
        const sized: ColumnDef<Row, unknown>[] = [
            { accessorKey: `id`, header: `ID`, size: 80 },
            { accessorKey: `name`, header: `Name` }
        ];
        render(<DataTable columns={sized} data={data} />);
        const [idHeader, nameHeader] = screen.getAllByRole(`columnheader`);
        expect(idHeader.style.width).toBe(`80px`);
        // Opting into sizing pins every column: the unsized one falls back to
        // TanStack's default 150px width (not auto). This is expected once
        // sizing is configured — the finding is only about the unconfigured case.
        expect(nameHeader.style.width).toBe(`150px`);
    });

    it(`pins widths when enableColumnResizing is set even without per-column sizes`, () => {
        render(
            <DataTable columns={columns} data={data} tableOptions={{ enableColumnResizing: true }} />
        );
        for (const header of screen.getAllByRole(`columnheader`)) {
            expect(header.style.width).toBe(`150px`);
        }
    });

    describe(`clickable rows (onRowClick)`, () => {
        it(`exposes clickable rows as focusable button-role targets`, () => {
            render(<DataTable columns={columns} data={data} onRowClick={() => undefined} />);
            const rows = screen.getAllByRole(`button`);
            expect(rows).toHaveLength(2);
            for (const row of rows) expect(row).toHaveAttribute(`tabindex`, `0`);
        });

        it(`does not add row role / tabindex when onRowClick is absent`, () => {
            const { container } = render(<DataTable columns={columns} data={data} />);
            expect(screen.queryByRole(`button`)).not.toBeInTheDocument();
            const bodyRows = container.querySelectorAll(`tbody tr`);
            for (const row of bodyRows) expect(row).not.toHaveAttribute(`tabindex`);
        });

        it(`activates onRowClick with Enter`, async () => {
            const user = userEvent.setup();
            const onRowClick = vi.fn();
            render(<DataTable columns={columns} data={data} onRowClick={onRowClick} />);
            const firstRow = screen.getAllByRole(`button`)[0];
            firstRow.focus();
            await user.keyboard(`{Enter}`);
            expect(onRowClick).toHaveBeenCalledTimes(1);
            expect(onRowClick.mock.calls[0][0]).toEqual(data[0]);
        });

        it(`activates onRowClick with Space`, () => {
            const onRowClick = vi.fn();
            render(<DataTable columns={columns} data={data} onRowClick={onRowClick} />);
            const secondRow = screen.getAllByRole(`button`)[1];
            fireEvent.keyDown(secondRow, { key: ` ` });
            expect(onRowClick).toHaveBeenCalledTimes(1);
            expect(onRowClick.mock.calls[0][0]).toEqual(data[1]);
        });

        it(`still fires onRowClick on mouse click`, () => {
            const onRowClick = vi.fn();
            render(<DataTable columns={columns} data={data} onRowClick={onRowClick} />);
            fireEvent.click(screen.getAllByRole(`button`)[0]);
            expect(onRowClick).toHaveBeenCalledTimes(1);
        });
    });
});
