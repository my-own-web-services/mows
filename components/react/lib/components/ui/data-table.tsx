/**
 * Thin wrapper around `@tanstack/react-table` rendered through the shadcn
 * `Table` primitive. Follows the canonical shadcn data-table recipe:
 *   https://ui.shadcn.com/docs/components/data-table
 *
 * The wrapper handles header/body/empty rendering and accepts:
 * - `columns` — TanStack column defs
 * - `data`    — row data
 * - `rowClassName(row)` — optional per-row class for selection/disabled styling
 * - `onRowClick(row)` / `onRowContextMenu(row, ev)` — optional row interactions
 *
 * Sorting, filtering and pagination are off by default — opt in by passing the
 * relevant TanStack options through `tableOptions`.
 */

import {
    type ColumnDef,
    type RowData,
    type TableOptions,
    flexRender,
    getCoreRowModel,
    useReactTable
} from "@tanstack/react-table";
import * as React from "react";

import { MowsContext } from "@/lib/mowsContext/MowsContext";
import { cn } from "@/lib/utils";
import {
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow
} from "./table";

export interface DataTableProps<T extends RowData> {
    readonly columns: ColumnDef<T, unknown>[];
    readonly data: T[];
    readonly className?: string;
    readonly emptyText?: React.ReactNode;
    readonly rowClassName?: (row: T) => string | undefined;
    readonly onRowClick?: (row: T, event: React.MouseEvent<HTMLTableRowElement>) => void;
    readonly onRowContextMenu?: (
        row: T,
        event: React.MouseEvent<HTMLTableRowElement>
    ) => void;
    /** Suppress the default header row. */
    readonly hideHeader?: boolean;
    /** Pass-through TanStack options (sorting, filtering, pagination, etc.). */
    readonly tableOptions?: Partial<TableOptions<T>>;
}

export const DataTable = <T extends RowData>({
    columns,
    data,
    className,
    emptyText,
    rowClassName,
    onRowClick,
    onRowContextMenu,
    hideHeader,
    tableOptions
}: DataTableProps<T>) => {
    // Optional lib translation; provider-free fallback for unit tests. A
    // caller-supplied `emptyText` always wins.
    const mows = React.useContext(MowsContext);
    const resolvedEmptyText = emptyText ?? mows?.t?.ui.noRows ?? `No rows`;
    const table = useReactTable<T>({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
        ...tableOptions
    });

    // Whether the caller opted into column sizing at all. We inspect the RAW
    // column defs (not `column.columnDef`, which TanStack pollutes with its
    // default `size: 150` for every column) plus the resize flag. Only then do
    // we pin an inline header width; otherwise every column would get
    // `width: 150px` and the content-proportional auto layout is destroyed
    // (finding 162).
    const sizingConfigured =
        tableOptions?.enableColumnResizing === true ||
        tableOptions?.defaultColumn?.size !== undefined ||
        columns.some((c) => c.size !== undefined);

    return (
        // Render the table directly (instead of via the shadcn `Table`
        // primitive) so callers can put scroll on this wrapper element and
        // give the table a constrained height. The primitive nests its own
        // `overflow-auto` div which prevents that.
        <div
            className={cn(`relative w-full overflow-auto`, className)}
        >
            <table className={`w-full caption-bottom text-sm`}>
                {!hideHeader && (
                <TableHeader>
                    {table.getHeaderGroups().map((hg) => (
                        <TableRow key={hg.id}>
                            {hg.headers.map((h) => (
                                <TableHead
                                    key={h.id}
                                    style={
                                        sizingConfigured
                                            ? { width: h.getSize() }
                                            : undefined
                                    }
                                >
                                    {h.isPlaceholder
                                        ? null
                                        : flexRender(
                                              h.column.columnDef.header,
                                              h.getContext()
                                          )}
                                </TableHead>
                            ))}
                        </TableRow>
                    ))}
                </TableHeader>
            )}
            <TableBody>
                {table.getRowModel().rows.length === 0 ? (
                    <TableRow>
                        <TableCell
                            colSpan={columns.length}
                            className={`text-muted-foreground text-center`}
                        >
                            {resolvedEmptyText}
                        </TableCell>
                    </TableRow>
                ) : (
                    table.getRowModel().rows.map((row) => (
                        <TableRow
                            key={row.id}
                            data-state={row.getIsSelected() ? `selected` : undefined}
                            // A clickable row is an interactive affordance, so it
                            // must be reachable and activatable by keyboard, not
                            // mouse-only (finding 136): expose it as a focusable
                            // button-role and map Enter/Space to a real click
                            // (which flows through `onClick` above), with a
                            // focus-visible ring.
                            role={onRowClick ? `button` : undefined}
                            tabIndex={onRowClick ? 0 : undefined}
                            className={cn(
                                onRowClick &&
                                    `cursor-pointer focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset`,
                                rowClassName?.(row.original)
                            )}
                            onClick={onRowClick ? (e) => onRowClick(row.original, e) : undefined}
                            onKeyDown={
                                onRowClick
                                    ? (e) => {
                                          if (e.key === `Enter` || e.key === ` `) {
                                              e.preventDefault();
                                              e.currentTarget.click();
                                          }
                                      }
                                    : undefined
                            }
                            onContextMenu={
                                onRowContextMenu
                                    ? (e) => onRowContextMenu(row.original, e)
                                    : undefined
                            }
                        >
                            {row.getVisibleCells().map((cell) => (
                                <TableCell key={cell.id}>
                                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                </TableCell>
                            ))}
                        </TableRow>
                    ))
                )}
            </TableBody>
            </table>
        </div>
    );
};
