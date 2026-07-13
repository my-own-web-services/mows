import { CSSProperties, JSX } from "react";
import { BsFillGridFill } from "react-icons/bs";
import { Skeleton } from "../../../ui/skeleton";
import { Slider } from "../../../ui/slider";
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

export interface GridListRowHandlerProps<ResourceType> {
    hideCheckboxSelection?: boolean;
    defaultGridColumnCount?: number;
    /**
     * Renders a single grid cell. Width and height are the cell's pixel dimensions
     * derived from the list width and the current column count.
     */
    cellRenderer: (item: ResourceType, width: number, height: number) => JSX.Element;
}

export default class GridListRowHandler<ResourceType extends BaseResource>
    implements ListRowHandler<ResourceType>
{
    id = `GridListRowHandler`;
    // Layout display name shown as a ButtonSelect option label — localized
    // via the active translation, English fallback only before the list is
    // bound to a context.
    get name(): string {
        return this.resourceList?.context?.t.resourceList.gridLayoutName ?? `Grid`;
    }
    icon = (<BsFillGridFill height={`100%`} />);
    direction = RowRendererDirection.Vertical;
    resourceList: InstanceType<typeof ResourceList> | undefined;
    rowHeight = 24;
    gridColumnCount: number;

    props: GridListRowHandlerProps<ResourceType>;

    constructor(props: GridListRowHandlerProps<ResourceType>) {
        this.props = props;
        this.gridColumnCount = props.defaultGridColumnCount ?? 10;
    }

    getMinimumBatchSize = (_totalCount: number): number => {
        return 50;
    };

    getLoadMoreItemsThreshold = (_totalCount: number): number => {
        return 20;
    };

    setSorting = (field: string, newDirection: SortDirection) => {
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
        const rl = this.resourceList;
        // Reserve the measured scrollbar width so the header lines up with
        // the grid rows — never a hardcoded 17px (overlay scrollbars are 0).
        const scrollbarWidth = rl?.state.scrollbarWidth ?? 0;
        const columnCountLabel = rl?.context?.t.resourceList.gridColumnCount;
        return (
            <div
                className={`relative flex h-8 justify-end border-t-1 border-b-1`}
                style={{ width: `calc(100% - ${scrollbarWidth}px)` }}
            >
                <Slider
                    className={`w-52`}
                    aria-label={columnCountLabel}
                    defaultValue={[this.gridColumnCount]}
                    max={50}
                    min={1}
                    step={1}
                    onValueChange={(value) => {
                        this.gridColumnCount = value[0];

                        this.resourceList?.forceUpdate();
                    }}
                ></Slider>
            </div>
        );
    };

    rowRenderer = (rowProps: RowComponentProps<ResourceType>) => {
        if (rowProps.data === undefined) return;
        const { index, style, data } = rowProps;

        const { items: allItems, handlers, total_count } = rowProps.data;

        const { onItemClick } = handlers;
        const gridColumnCount = this.gridColumnCount;
        const startIndex = index * gridColumnCount;
        const endIndex = startIndex + gridColumnCount;
        const rowItems = allItems.slice(startIndex, endIndex);
        const cellSize = data.listWidth / gridColumnCount;

        return (
            <div className={cn(`GridRow`)} style={{ ...style }}>
                {rowItems.map((item, i) => {
                    const actualListIndex = index * gridColumnCount + i;

                    if (actualListIndex >= total_count) return;

                    const key = `GridRowItem` + actualListIndex;

                    // Not-yet-loaded cell: render a skeleton placeholder
                    // so the grid keeps its predictable layout instead of
                    // flashing empty gaps during load / fast scrolling.
                    if (item === undefined) {
                        return (
                            <div
                                aria-hidden
                                className={cn(
                                    `GridRowItemSkeleton float-left h-full overflow-hidden p-1`
                                )}
                                style={{ width: `calc(100% / ${gridColumnCount})` }}
                                key={key}
                            >
                                <Skeleton className={`h-full w-full`} />
                            </div>
                        );
                    }

                    const isSelected = data.selectedItems[actualListIndex] === true;

                    const isLastSelected = actualListIndex === data.lastSelectedItemIndex;

                    return (
                        <div
                            id={`${data.listInstanceId}-option-${actualListIndex}`}
                            role={`option`}
                            aria-selected={isSelected}
                            onClick={(e) => onItemClick?.(e, item, actualListIndex)}
                            onContextMenu={(e) => {
                                onItemClick?.(e, item, actualListIndex, true);
                            }}
                            className={cn(
                                `GridRowItem`,
                                isSelected && `bg-secondary/60`,
                                isLastSelected && `bg-secondary/100`,
                                `float-left h-full cursor-default overflow-hidden p-1 text-ellipsis outline-1 select-none`
                            )}
                            style={{
                                width: `calc(100% / ${gridColumnCount})`
                            }}
                            key={key}
                        >
                            {this.props.cellRenderer(item, cellSize, cellSize)}
                        </div>
                    );
                })}
            </div>
        );
    };

    getRowCount = (itemCount: number): number => {
        return Math.ceil(itemCount / this.gridColumnCount);
    };
    getRowHeight = (width: number, _height: number): number => {
        return width / this.gridColumnCount;
    };
    getItemKey = (_items: (ResourceType | undefined)[], index: number): number => {
        return index * this.gridColumnCount;
    };
    isItemLoaded = (items: (ResourceType | undefined)[], rowIndex: number): boolean => {
        const startIndex = rowIndex * this.gridColumnCount;
        const endIndex = startIndex + this.gridColumnCount;

        return (
            items.filter((item, i) => i >= startIndex && i < endIndex && item !== undefined)
                .length === this.gridColumnCount
        );
    };
    getStartIndexAndLimit = (
        startIndex: number,
        limit: number
    ): { startIndex: number; limit: number } => {
        return {
            startIndex: startIndex * this.gridColumnCount,
            limit: limit * this.gridColumnCount
        };
    };
    getSelectedItemsAfterKeypress = (
        e: React.KeyboardEvent<HTMLDivElement>,
        _items: (ResourceType | undefined)[],
        total_count: number,
        selectedItems: (boolean | undefined)[],
        lastSelectedItemIndex: number | undefined,
        arrowKeyShiftSelectItemIndex: number | undefined
    ) => {
        const keyOptions = [`ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`];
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

                const lastItemIndex = total_count - 1;

                const newItemIndex = (() => {
                    if (e.key === `ArrowUp`) {
                        const mb = lastSelectedItemIndex - this.gridColumnCount;

                        // `mb >= 0` (not `> 0`) so moving up into the very
                        // first row can land on the top-left cell (index 0)
                        // instead of wrapping to the bottom.
                        return mb >= 0
                            ? mb
                            : lastItemIndex -
                                  (lastItemIndex % this.gridColumnCount) +
                                  (lastSelectedItemIndex % this.gridColumnCount);
                    } else if (e.key === `ArrowDown`) {
                        const mb = lastSelectedItemIndex + this.gridColumnCount;
                        // `mb <= lastItemIndex` (not `<`) so moving down onto
                        // the very last cell selects it instead of being
                        // skipped and wrapping to the top.
                        return mb <= lastItemIndex
                            ? mb
                            : 0 + (lastSelectedItemIndex % this.gridColumnCount);
                    } else if (e.key === `ArrowLeft`) {
                        const mb = lastSelectedItemIndex - 1;
                        return mb >= 0 ? mb : lastItemIndex;
                    } else if (e.key === `ArrowRight`) {
                        const mb = lastSelectedItemIndex + 1;
                        return mb <= lastItemIndex ? mb : 0;
                    } else {
                        return lastSelectedItemIndex;
                    }
                })();

                const newRowIndex = Math.floor(newItemIndex / this.gridColumnCount);
                const lastRowIndex = Math.floor(lastSelectedItemIndex / this.gridColumnCount);

                return {
                    nextSelectedItemIndex: newItemIndex,
                    scrollToRowIndex: newRowIndex === lastRowIndex ? undefined : newRowIndex,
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

export interface GridColumn<ResourceType> {
    field: string;
    alternateField?: string;
    label: string;
    direction: SortDirection;
    widthPercent: number;
    minWidthPixels: number;
    enabled: boolean;
    render: (item: ResourceType, style: CSSProperties, className: string) => JSX.Element;
}
