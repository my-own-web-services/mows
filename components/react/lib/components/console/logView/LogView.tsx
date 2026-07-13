import SearchInput from "@/components/input/searchInput/SearchInput";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { Trash2 } from "lucide-react";
import { PureComponent, type CSSProperties, type ReactNode } from "react";

export interface LogViewProps {
    readonly className?: string;
    readonly style?: CSSProperties;
    /** The log lines to display, in arrival order. The view is purely controlled. */
    readonly lines: ReadonlyArray<string>;
    /** Hide the toolbar (search + clear). Default: false. */
    readonly hideToolbar?: boolean;
    /**
     * Invoked when the user clicks the clear button. The consumer is
     * responsible for actually emptying its lines array. If omitted, the
     * clear button is hidden.
     */
    readonly onClear?: () => void;
    /** Toolbar / state labels. */
    readonly placeholders?: {
        readonly search?: string;
        readonly clear?: string;
        readonly empty?: string;
        /**
         * Accessible name for the scrollable log region (a `role="log"`
         * live region). Screen readers announce it as the widget's landmark
         * identity. Default: `Log output`.
         */
        readonly label?: string;
    };
}

interface LogViewState {
    readonly search: string;
    readonly autoscroll: boolean;
}

/** A line paired with its index in the ORIGINAL (unfiltered) lines array. */
interface LogRow {
    readonly index: number;
    readonly text: string;
}

export class LogView extends PureComponent<LogViewProps, LogViewState> {
    private scrollViewportRef: HTMLDivElement | null = null;

    // Lowercase every line exactly once, cached by the `lines` array
    // reference. A streaming log hands us a fresh array per append, so we
    // recompute only then — never once per filter keystroke.
    private loweredCache: {
        readonly lines: ReadonlyArray<string>;
        readonly lowered: ReadonlyArray<string>;
    } | null = null;

    // Cache the filtered rows by (lines reference, lowerSearch) so a plain
    // re-render (e.g. a parent re-render that does not change lines or search)
    // does not re-run the O(n) filter.
    private filteredCache: {
        readonly lines: ReadonlyArray<string>;
        readonly lowerSearch: string;
        readonly rows: ReadonlyArray<LogRow>;
    } | null = null;

    state: LogViewState = {
        search: ``,
        autoscroll: true
    };

    private getLowered = (lines: ReadonlyArray<string>): ReadonlyArray<string> => {
        if (this.loweredCache?.lines === lines) return this.loweredCache.lowered;
        const lowered = lines.map((line) => line.toLowerCase());
        this.loweredCache = { lines, lowered };
        return lowered;
    };

    private getFilteredRows = (
        lines: ReadonlyArray<string>,
        lowerSearch: string
    ): ReadonlyArray<LogRow> => {
        if (
            this.filteredCache &&
            this.filteredCache.lines === lines &&
            this.filteredCache.lowerSearch === lowerSearch
        ) {
            return this.filteredCache.rows;
        }
        let rows: LogRow[];
        if (!lowerSearch) {
            rows = lines.map((text, index) => ({ index, text }));
        } else {
            const lowered = this.getLowered(lines);
            rows = [];
            for (let index = 0; index < lines.length; index++) {
                if (lowered[index]!.includes(lowerSearch)) {
                    rows.push({ index, text: lines[index]! });
                }
            }
        }
        this.filteredCache = { lines, lowerSearch, rows };
        return rows;
    };

    componentDidMount = () => {
        this.scrollToBottom();
    };

    componentDidUpdate = (prevProps: LogViewProps) => {
        if (prevProps.lines !== this.props.lines && this.state.autoscroll) {
            this.scrollToBottom();
        }
    };

    scrollToBottom = () => {
        const el = this.scrollViewportRef;
        if (!el) return;
        requestAnimationFrame(() => {
            el.scrollTop = el.scrollHeight;
        });
    };

    handleScroll = () => {
        const el = this.scrollViewportRef;
        if (!el) return;
        const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
        const shouldAutoscroll = distanceFromBottom < 24;
        if (shouldAutoscroll !== this.state.autoscroll) {
            this.setState({ autoscroll: shouldAutoscroll });
        }
    };

    setScrollRef = (el: HTMLDivElement | null) => {
        this.scrollViewportRef = el;
    };

    setSearch = (search: string) => this.setState({ search });

    render = (): ReactNode => {
        const { hideToolbar, placeholders, className, style, lines, onClear } =
            this.props;
        const { search } = this.state;

        const lowerSearch = search.trim().toLowerCase();
        const filtered = this.getFilteredRows(lines, lowerSearch);
        const clearLabel = placeholders?.clear ?? `Clear log`;
        const regionLabel = placeholders?.label ?? `Log output`;

        return (
            <div
                style={style}
                className={cn(
                    `LogView flex h-full min-h-0 flex-col overflow-hidden rounded-md border bg-card font-mono text-xs`,
                    className
                )}
            >
                {!hideToolbar && (
                    <div className={`flex shrink-0 items-center gap-2 border-b p-2`}>
                        <div className={`flex-1`}>
                            <SearchInput
                                value={search}
                                onValueChange={this.setSearch}
                                placeholder={placeholders?.search ?? `Filter…`}
                            />
                        </div>
                        {onClear && (
                            <TooltipProvider delayDuration={400}>
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            variant={`ghost`}
                                            size={`icon-sm`}
                                            onClick={onClear}
                                            aria-label={clearLabel}
                                        >
                                            <Trash2 aria-hidden />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>{clearLabel}</TooltipContent>
                                </Tooltip>
                            </TooltipProvider>
                        )}
                    </div>
                )}
                <ScrollArea
                    className={`min-h-0 flex-1`}
                    viewportRef={this.setScrollRef}
                    onScrollCapture={this.handleScroll}
                >
                    {/*
                     * role="log" (implicit aria-live=polite) gives the
                     * scrollable output a landmark identity and makes newly
                     * appended lines announce to assistive technology without
                     * stealing focus. The wrapper is stable across the
                     * empty / populated branches so the live region persists.
                     */}
                    <div role={`log`} aria-label={regionLabel} aria-live={`polite`}>
                        {filtered.length === 0 ? (
                            <div
                                className={`text-muted-foreground p-4 text-center text-sm`}
                            >
                                {placeholders?.empty ?? `No log lines.`}
                            </div>
                        ) : (
                            <ul className={`flex flex-col`}>
                                {filtered.map((row) => (
                                    // Key on the line's index in the ORIGINAL
                                    // array (stable identity) so filtering out a
                                    // leading line does not re-key and re-render
                                    // every row below it.
                                    <li
                                        key={row.index}
                                        className={`text-foreground hover:bg-accent/30 px-3 py-0.5 break-words whitespace-pre-wrap`}
                                    >
                                        {row.text}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </ScrollArea>
            </div>
        );
    };
}

export default LogView;
