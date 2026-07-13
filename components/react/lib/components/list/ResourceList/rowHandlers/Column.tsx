import { LucideColumns3 } from "lucide-react";
import { beginDrag, getDragSession } from "../dragBus";
import { CSSProperties, JSX, useContext } from "react";
import { MowsContext } from "../../../../lib/mowsContext/MowsContext";
import { FaThList } from "react-icons/fa";
import { IoChevronUp } from "react-icons/io5";
import { match } from "ts-pattern";
import OptionPicker from "../../../input/optionPicker/OptionPicker";
import { Button } from "../../../ui/button";
import { Checkbox } from "../../../ui/checkbox";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "../../../ui/resizable";
import { Skeleton } from "../../../ui/skeleton";
import { cn } from "../../../../lib/utils";
import ResourceList from "../ResourceList";
import {
    BaseResource,
    ListRowHandler,
    LoadItemMode,
    RowComponentProps,
    RowRendererDirection,
    SelectedItemsAfterKeypress,
    SortDirection
} from "../ResourceListTypes";
import { getSelectedCount } from "../utils";

export interface ColumnListRowHandlerProps<ResourceType> {
    columns: Column<ResourceType>[];
    hideSelectionCheckboxColumn?: boolean;
    hideColumnPicker?: boolean;
    hideColumnHeader?: boolean;
    disableColumnSorting?: boolean;
    disableColumnResizing?: boolean;
    rowHeightPixels?: number;
    selectAllTitle?: string;
    /**
     * Per-row data attributes. The returned record is spread onto each
     * row's outer `<div>` — typically used to stamp
     * `data-actionscope` / `data-item-id` so the global context menu
     * picks the row up regardless of which cell (or row gutter) the
     * user right-clicks on. Returning attributes here means the entire
     * row area is the right-click target, not just the inner cell text.
     */
    rowAttributes?: (item: ResourceType) => Record<string, string>;
}

export interface ColumnListRowHandlerState<ResourceType> {
    columns: Column<ResourceType>[];
}

export default class ColumnListRowHandler<ResourceType extends BaseResource>
    implements ListRowHandler<ResourceType>
{
    id = `ColumnListRowHandler`;
    // Layout display name shown as a ButtonSelect option label — read from
    // the active translation so it is localized. Falls back to English only
    // when the list is not yet bound to a context.
    get name(): string {
        return this.resourceList?.context?.t.resourceList.columnLayoutName ?? `Columns`;
    }
    icon = (<FaThList height={`100%`} />);
    direction = RowRendererDirection.Vertical;
    resourceList: InstanceType<typeof ResourceList> | undefined;
    rowHeightPixels = 24;
    props: ColumnListRowHandlerProps<ResourceType>;
    columns: Column<ResourceType>[];

    constructor(props: ColumnListRowHandlerProps<ResourceType>) {
        this.props = props;

        if (props.rowHeightPixels !== undefined) {
            this.rowHeightPixels = props.rowHeightPixels;
        }

        this.checkColumns(props.columns);
        this.columns = props.columns;
    }

    checkColumns = (columns: Column<ResourceType>[]) => {
        const fieldNames = columns.map((c) => c.field);
        const uniqueFieldNames = Array.from(new Set(fieldNames));
        if (fieldNames.length !== uniqueFieldNames.length) {
            throw new Error(`Column field names must be unique`);
        }

        const sortedColumns = columns.filter((c) => c.direction !== SortDirection.Neutral);
        if (sortedColumns.length > 1) {
            const sortedColumnNames = sortedColumns.map((c) => c.field).join(`, `);
            throw new Error(
                `Only one column can have the sort order set to anything but neutral. The following columns are wrong: ${sortedColumnNames}`
            );
        }
    };

    getMinimumBatchSize = (_totalCount: number): number => {
        return 50;
    };

    getLoadMoreItemsThreshold = (_totalCount: number): number => {
        return 20;
    };

    setColumSorting = (field: string, newDirection: SortDirection) => {
        this.columns = this.columns.map((c) => {
            if (c.field === field) {
                c.direction = newDirection;
            } else {
                c.direction = SortDirection.Neutral;
            }
            return c;
        });

        this.resourceList?.setState(
            {
                sortBy: field,
                sortDirection: newDirection
            },
            () => {
                this.resourceList?.loadItems(LoadItemMode.Reload);
                this.resourceList?.forceUpdate();
            }
        );
    };

    headerRenderer = () => {
        const columns = this.columns;
        const activeColumns = columns.filter((c) => c.enabled);

        if (this.props.hideColumnHeader === true) return <></>;

        const rl = this.resourceList;
        const selectAllLabel = this.props.selectAllTitle ?? rl?.context?.t.resourceList.selectAll;
        // Reserve exactly the measured scrollbar width so the (non-scrolling)
        // header stays column-aligned with the rows. 0 on overlay-scrollbar
        // platforms (macOS/mobile) — never a hardcoded 17px.
        const scrollbarWidth = rl?.state.scrollbarWidth ?? 0;

        return (
            <div
                className={`relative flex h-8 border-b-1`}
                style={{ width: `calc(100% - ${scrollbarWidth}px)` }}
            >
                {this.props.hideSelectionCheckboxColumn !== true && (
                    <div className={`flex h-full w-8 items-center justify-center`}>
                        <Checkbox
                            checked={
                                getSelectedCount(rl?.state.selectedItems) ===
                                    rl?.state.totalItemCount &&
                                (rl?.state.totalItemCount ?? 0) > 0
                            }
                            onCheckedChange={(checkedState) => {
                                if (checkedState.valueOf()) {
                                    rl?.selectAll();
                                } else {
                                    rl?.deselectAll();
                                }
                            }}
                            title={selectAllLabel}
                            aria-label={selectAllLabel}
                        ></Checkbox>
                    </div>
                )}
                <ResizablePanelGroup
                    className={`group items-center`}
                    direction={`horizontal`}
                    onLayout={(l) => {
                        // react-resizable-panels fires onLayout continuously
                        // while dragging. Apply every column width first, then
                        // force a SINGLE re-render — not one per column per tick.
                        let changed = false;
                        l.forEach((widthPercent, index) => {
                            const col = activeColumns[index];
                            if (col) {
                                col.widthPercent = widthPercent;
                                changed = true;
                            }
                        });
                        if (changed) this.resourceList?.forceUpdate();
                    }}
                >
                    {activeColumns.flatMap((column, index) => {
                        const disableColumnSorting =
                            this.props.disableColumnSorting === true ||
                            column.disableSorting === true;

                        const disableColumnResizing =
                            this.props.disableColumnResizing === true ||
                            column.disableResizing === true;

                        const isLastColumn = index === activeColumns.length - 1;
                        // aria-sort is only valid on grid/columnheader roles;
                        // this virtualised list is not a real grid, so we
                        // convey the sort state through the sort button's
                        // accessible name instead (keeps axe/ARIA valid).
                        const rlStrings = this.resourceList?.context?.t.resourceList;
                        const sortStateLabel = match(column.direction)
                            .with(SortDirection.Ascending, () => rlStrings?.sortedAscending)
                            .with(SortDirection.Descending, () => rlStrings?.sortedDescending)
                            .with(SortDirection.Neutral, () => rlStrings?.sortColumnLabel)
                            .exhaustive();
                        const sortAriaLabel = [column.label, sortStateLabel]
                            .filter(Boolean)
                            .join(`, `);
                        const sortIndicator = disableColumnSorting
                            ? null
                            : match(column.direction)
                                  .with(SortDirection.Ascending, () => (
                                      <IoChevronUp aria-hidden />
                                  ))
                                  .with(SortDirection.Descending, () => (
                                      <IoChevronUp aria-hidden className={`mt-[1px] rotate-180`} />
                                  ))
                                  .with(SortDirection.Neutral, () => null)
                                  .exhaustive();
                        return [
                            <ResizablePanel
                                minSize={5}
                                defaultSize={column.widthPercent}
                                key={column.field + index}
                                className={`flex items-center overflow-hidden font-medium text-ellipsis select-none`}
                            >
                                {disableColumnSorting ? (
                                    <span
                                        className={cn(
                                            `flex items-center gap-2 overflow-hidden px-2 text-ellipsis whitespace-nowrap`
                                        )}
                                    >
                                        {column.disableLabel ? null : column.label}
                                    </span>
                                ) : (
                                    <Button
                                        variant={`ghost`}
                                        type={`button`}
                                        aria-label={sortAriaLabel || undefined}
                                        className={cn(
                                            `flex h-full w-full items-center justify-start gap-2 overflow-hidden rounded-none px-2 font-medium text-ellipsis whitespace-nowrap`
                                        )}
                                        onClick={() => {
                                            this.setColumSorting(
                                                column.field,
                                                match(column.direction)
                                                    .with(
                                                        SortDirection.Ascending,
                                                        () => SortDirection.Descending
                                                    )
                                                    .with(
                                                        SortDirection.Descending,
                                                        () => SortDirection.Neutral
                                                    )
                                                    .with(
                                                        SortDirection.Neutral,
                                                        () => SortDirection.Ascending
                                                    )
                                                    .exhaustive()
                                            );
                                        }}
                                    >
                                        {column.disableLabel ? null : (
                                            <span className={`overflow-hidden text-ellipsis`}>
                                                {column.label}
                                            </span>
                                        )}
                                        {sortIndicator}
                                    </Button>
                                )}
                            </ResizablePanel>,
                            !isLastColumn && !disableColumnResizing && (
                                <ResizableHandle
                                    className={cn(
                                        `group-hover:bg-border bg-border/40 hover:bg-accent active:bg-accent h-3/4`
                                    )}
                                    key={column.field + index + `Handle`}
                                />
                            )
                        ];
                    })}
                </ResizablePanelGroup>
                {this.props.hideColumnPicker !== true && (
                    <span className={`absolute top-0 -right-4`}>
                        <OptionPicker
                            triggerComponent={<LucideColumns3 />}
                            triggerSize={`icon-xs`}
                            header={this.resourceList?.context?.t.resourceList.columnsHeader ?? `Columns`}
                            showCount={false}
                            onOptionChange={(id: string, enabled: boolean) => {
                                this.columns = columns.map((c) => {
                                    if (c.field === id) {
                                        c.enabled = enabled;
                                    }
                                    return c;
                                });
                                this.resourceList?.forceUpdate();
                            }}
                            options={columns.map((column) => {
                                return {
                                    id: column.field,
                                    label: column.label,
                                    enabled: column.enabled
                                };
                            })}
                        />
                    </span>
                )}
            </div>
        );
    };

    rowRenderer = (rowProps: RowComponentProps<ResourceType>) => {
        return (
            <ColumnRow<ResourceType>
                rowProps={rowProps}
                columns={this.columns}
                hideSelectionCheckboxColumn={this.props.hideSelectionCheckboxColumn === true}
                rowAttributes={this.props.rowAttributes}
                listInstanceId={rowProps.data?.listInstanceId}
            />
        );
    };

    getRowCount = (itemCount: number): number => {
        return itemCount;
    };
    getRowHeight = (_width: number, _height: number): number => {
        return this.rowHeightPixels;
    };
    getItemKey = (_items: (ResourceType | undefined)[], index: number): number => {
        return index;
    };
    isItemLoaded = (items: (ResourceType | undefined)[], index: number): boolean => {
        return items[index] !== undefined;
    };
    getStartIndexAndLimit = (
        startIndex: number,
        limit: number
    ): { startIndex: number; limit: number } => {
        return { startIndex, limit };
    };
    getSelectedItemsAfterKeypress = (
        e: React.KeyboardEvent<HTMLDivElement>,
        items: (ResourceType | undefined)[],
        total_count: number,
        selectedItems: (boolean | undefined)[],
        lastSelectedItemIndex: number | undefined,
        arrowKeyShiftSelectItemIndex: number | undefined
    ) => {
        const keyOptions = [`ArrowUp`, `ArrowDown`];
        if (keyOptions.includes(e.key)) {
            const def: SelectedItemsAfterKeypress = {
                scrollToRowIndex: 0,
                nextSelectedItemIndex: 0
            };

            if (Object.keys(selectedItems).length === 0) {
                return def;
            } else {
                if (lastSelectedItemIndex === undefined) {
                    return def;
                }

                let newIndex =
                    e.key === `ArrowUp` ? lastSelectedItemIndex - 1 : lastSelectedItemIndex + 1;

                // Wrap against the total item count, NOT items.length —
                // items is the sparse cache (highest loaded index + 1),
                // so on any list larger than one fetched page ArrowDown
                // would otherwise snap back to row 0 at the cache
                // boundary instead of advancing. scrollToRow triggers the
                // InfiniteLoader to fetch the newly targeted window.
                if (newIndex >= total_count) {
                    newIndex = 0;
                } else if (newIndex < 0) {
                    newIndex = total_count - 1;
                }

                return {
                    scrollToRowIndex: newIndex,
                    nextSelectedItemIndex: newIndex,
                    arrowKeyShiftSelectItemIndex: (() => {
                        if (e.shiftKey) {
                            if (arrowKeyShiftSelectItemIndex === undefined) {
                                return lastSelectedItemIndex;
                            }
                            return arrowKeyShiftSelectItemIndex;
                        } else {
                            return undefined;
                        }
                    })()
                };
            }
        }
    };
}

const REORDER_DATA_TYPE = `application/x-mows-resourcelist-reorder`;

interface ColumnRowProps<ResourceType extends BaseResource> {
    rowProps: RowComponentProps<ResourceType>;
    columns: Column<ResourceType>[];
    hideSelectionCheckboxColumn: boolean;
    rowAttributes?: (item: ResourceType) => Record<string, string>;
    listInstanceId: string | undefined;
}

const ColumnRow = <ResourceType extends BaseResource>(props: ColumnRowProps<ResourceType>) => {
    const { rowProps, columns, hideSelectionCheckboxColumn, rowAttributes, listInstanceId } = props;
    const mows = useContext(MowsContext);

    if (rowProps.data === undefined) return null;
    const item = rowProps.data.items?.[rowProps.index];
    const style = rowProps.style;

    // Not-yet-loaded row: the row height is fixed and predictable, so
    // render a skeleton placeholder instead of a blank gap while the
    // window is fetched. Given a distinct class so row-counting queries
    // never mistake a placeholder for a real row.
    if (!item) {
        return (
            <div
                style={{ ...style }}
                aria-hidden
                className={`ResourceListSkeletonRow flex w-full items-center gap-2 px-2`}
            >
                {!hideSelectionCheckboxColumn && (
                    <div className={`flex h-full w-8 shrink-0 items-center justify-center`}>
                        <Skeleton className={`size-4 rounded-sm`} />
                    </div>
                )}
                <Skeleton className={`h-3 w-1/2`} />
            </div>
        );
    }

    const isSelected = rowProps.data.selectedItems[rowProps.index] === true;
    const isLastSelected = rowProps.data.lastSelectedItemIndex === rowProps.index;
    const optionId = `${rowProps.data.listInstanceId}-option-${rowProps.index}`;
    const reorderable = rowProps.data.reorderable === true;
    // Scope drag-and-drop reordering to a single list instance — without
    // this, a row dragged out of list A could "land" in list B and fire
    // its onReorder with an index from a different dataset.
    const reorderScope = `${rowProps.data.listInstanceId}:${rowProps.data.resourceType}`;

    const onItemClick = (e: React.MouseEvent<HTMLDivElement, MouseEvent>) => {
        rowProps.data?.handlers.onItemClick?.(e, item, rowProps.index);
    };

    const onContextMenu = (e: React.MouseEvent<HTMLDivElement, MouseEvent>) => {
        rowProps.data?.handlers.onItemClick?.(e, item, rowProps.index, true);
    };

    const onDragStart = (e: React.DragEvent<HTMLDivElement>) => {
        if (!reorderable) return;
        // Multi-row drag: when the dragged row is part of the current
        // selection, the drag carries every selected index. When the
        // dragged row is NOT selected, only that row moves (the
        // selection is left alone). This matches the affordance of
        // file managers and most reorderable tables.
        const selectedItems = rowProps.data?.selectedItems ?? [];
        const isDraggedRowSelected = selectedItems[rowProps.index] === true;
        const indices = isDraggedRowSelected
            ? selectedItems.reduce<number[]>((acc, sel, i) => {
                  if (sel === true) acc.push(i);
                  return acc;
              }, [])
            : [rowProps.index];
        const allItems = rowProps.data?.items ?? [];
        const movedItems = indices
            .map((i) => allItems[i])
            .filter((x): x is ResourceType => x !== undefined);
        const payload = indices.join(`,`);
        e.dataTransfer.effectAllowed = `move`;
        // The MIME payload only exists to flag dragover as one of OUR
        // reorder drags — actual item data + acceptance check is
        // handled through the module-level bus, which can carry
        // anything (no JSON limits, no read-during-dragover quirks).
        e.dataTransfer.setData(REORDER_DATA_TYPE, `${reorderScope}:${payload}`);
        e.dataTransfer.setData(`text/plain`, payload);

        beginDrag({
            sourceListInstanceId: rowProps.data!.listInstanceId,
            resourceType: rowProps.data!.resourceType,
            fromIndices: indices,
            items: movedItems
        });
    };

    // Insert position derived from pointer Y relative to the row:
    // upper half → before this row (index), lower half → after this
    // row (index + 1). The list renders the single shared line at the
    // returned boundary.
    const computeInsertBefore = (e: React.DragEvent<HTMLDivElement>): number => {
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const half = rect.top + rect.height / 2;
        return e.clientY < half ? rowProps.index : rowProps.index + 1;
    };

    const onDragOver = (e: React.DragEvent<HTMLDivElement>) => {
        if (!reorderable) return;
        // dataTransfer is read-only during dragover, so we can only
        // check the available types. Guarding by our reorder MIME
        // means an unrelated drag (e.g. a file drag from the OS)
        // doesn't draw an insertion line.
        if (!e.dataTransfer.types.includes(REORDER_DATA_TYPE)) return;
        // Cross-list acceptance: the bus knows which list owns the
        // drag. If this list won't accept it, leave the event
        // un-prevented so the browser shows the no-drop cursor and
        // no indicator line is drawn.
        const session = getDragSession();
        if (
            session &&
            rowProps.data?.acceptsDragFrom &&
            !rowProps.data.acceptsDragFrom(session.sourceListInstanceId)
        ) {
            return;
        }
        e.preventDefault();
        e.dataTransfer.dropEffect = `move`;
        rowProps.data?.onDragIndicatorChange?.(computeInsertBefore(e));
    };

    const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
        if (!reorderable) return;
        rowProps.data?.onDragIndicatorChange?.(null);
        const session = getDragSession();
        if (!session) return;
        if (
            rowProps.data?.acceptsDragFrom &&
            !rowProps.data.acceptsDragFrom(session.sourceListInstanceId)
        ) {
            return;
        }
        e.preventDefault();
        rowProps.data?.handleDrop?.(computeInsertBefore(e));
    };

    const onDragEnd = () => {
        if (!reorderable) return;
        // Drag aborted or dropped outside an accepting target — clear
        // the indicator either way.
        rowProps.data?.onDragIndicatorChange?.(null);
        rowProps.data?.handleDragEnd?.();
    };

    const rowAttrs = rowAttributes?.(item) ?? {};

    return (
        <div
            style={{ ...style }}
            {...rowAttrs}
            id={optionId}
            role={`option`}
            aria-selected={isSelected}
            onContextMenu={onContextMenu}
            draggable={reorderable}
            onDragStart={reorderable ? onDragStart : undefined}
            onDragOver={reorderable ? onDragOver : undefined}
            onDrop={reorderable ? onDrop : undefined}
            onDragEnd={reorderable ? onDragEnd : undefined}
            className={cn(
                `ColumnListRowRenderer hover:bg-secondary/100 relative flex w-full flex-row gap-[1px] overflow-hidden whitespace-nowrap select-none`,
                isSelected && `bg-secondary/60`,
                isLastSelected && `bg-secondary/100`
            )}
        >
            {!hideSelectionCheckboxColumn && (
                // A <label> wrapping the control makes the full 32px gutter a
                // real hit target for the checkbox — no bare `div onClick`
                // and no faked `ctrlKey` on a synthetic event.
                <label className={`flex h-full w-8 cursor-pointer items-center justify-center`}>
                    <Checkbox
                        checked={isSelected}
                        onCheckedChange={() =>
                            rowProps.data?.handlers.onToggleSelect?.(rowProps.index, item)
                        }
                        aria-label={mows?.t.resourceList.selectRow}
                    ></Checkbox>
                </label>
            )}

            {columns
                .filter((c) => c.enabled)
                .map((column, index) => {
                    return (
                        <span
                            onClick={onItemClick}
                            key={column.field + index}
                            className={`flex h-full items-center overflow-hidden text-ellipsis whitespace-nowrap`}
                            style={{
                                flex: `${column.widthPercent} 1 0px`
                            }}
                        >
                            <span className={`p-2`}>
                                {column.render(item, {}, `w-full`, listInstanceId ?? ``)}
                            </span>
                        </span>
                    );
                })}
        </div>
    );
};

export interface Column<ResourceType> {
    field: string;
    label: string;
    direction: SortDirection;
    widthPercent: number;
    minWidthPixels: number;
    enabled: boolean;
    disableSorting?: boolean;
    disableResizing?: boolean;
    disableLabel?: boolean;
    render: (
        item: ResourceType,
        style: CSSProperties,
        className: string,
        listId: string
    ) => JSX.Element;
}
