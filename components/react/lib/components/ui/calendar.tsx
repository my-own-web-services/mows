import { Button, buttonVariants } from "@/components/ui/button";
import { MowsContext } from "@/lib/mowsContext/MowsContext";
import { cn } from "@/lib/utils";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, X } from "lucide-react";
import * as React from "react";
import {
    type ChevronProps,
    DayButton,
    DayPicker,
    getDefaultClassNames,
    type Locale,
    type Matcher,
    type RootProps,
    type WeekNumberProps
} from "react-day-picker";
import { de as deLocale, enUS } from "react-day-picker/locale";

const YEARS_PER_PAGE = 20;

// Map a BCP-47 language code (from MowsContext) to a date-fns / rdp locale.
// Falls back to en-US for any code we don't ship a locale for. Extend this
// map when the lib grows more shipped languages.
const localeForCode = (code: string | undefined): Locale => {
    if (!code) return enUS;
    const normalized = code.toLowerCase();
    if (normalized === `de` || normalized.startsWith(`de-`)) return deLocale;
    return enUS;
};

// The caption's year button lives inside the DayPicker subtree (rendered by
// `CalendarCaptionLabel`), so it can't reach Calendar's closure directly.
// A context bridges the open-callback, the label, and a registration hook so
// Calendar can restore focus to the button when the year picker closes.
interface CalendarCaptionContextValue {
    onYearClick: () => void;
    registerYearButton: (el: HTMLButtonElement | null) => void;
    selectYearLabel: string;
}

const CalendarCaptionContext = React.createContext<CalendarCaptionContextValue | null>(
    null
);

const Calendar = ({
    className,
    classNames,
    showOutsideDays = false,
    captionLayout = `label`,
    buttonVariant = `ghost`,
    formatters,
    components,
    month: monthProp,
    defaultMonth,
    onMonthChange: onMonthChangeProp,
    disabled,
    disableFuture,
    locale: localeProp,
    ...props
}: React.ComponentProps<typeof DayPicker> & {
    buttonVariant?: React.ComponentProps<typeof Button>[`variant`];
    disableFuture?: boolean;
}) => {
    const defaultClassNames = getDefaultClassNames();

    // Read language + translations optionally: `<Calendar>` is a ui/ primitive
    // that must also work context-free (fallback to English + en-US locale).
    const mows = React.useContext(MowsContext);
    const t = mows?.t;
    const resolvedLocale = localeProp ?? localeForCode(mows?.currentLanguage?.code);
    const localeCode = resolvedLocale.code ?? `en-US`;

    const yearPickerLabel = t?.calendar.yearPicker ?? `Year picker`;
    const selectYearLabel = t?.calendar.selectYear ?? `Select year`;
    const previousYearsLabel = t?.calendar.previousYears ?? `Previous years`;
    const nextYearsLabel = t?.calendar.nextYears ?? `Next years`;
    const closeYearPickerLabel = t?.calendar.closeYearPicker ?? `Close year picker`;

    // Recompute "today" so the `disableFuture` boundary and the year picker's
    // future-year cutoff don't go stale in a long-lived SPA that stays mounted
    // across midnight (dashboards sit open for days). Refresh on tab focus /
    // visibility change and schedule a timer for the next local midnight so a
    // continuously-visible tab also rolls over (finding 159).
    const [today, setToday] = React.useState(() => new Date());
    React.useEffect(() => {
        const refresh = () => setToday(new Date());
        const onVisibility = () => {
            if (document.visibilityState === `visible`) refresh();
        };
        document.addEventListener(`visibilitychange`, onVisibility);
        window.addEventListener(`focus`, refresh);
        let timer: ReturnType<typeof setTimeout>;
        const scheduleMidnight = () => {
            const now = new Date();
            const nextMidnight = new Date(
                now.getFullYear(),
                now.getMonth(),
                now.getDate() + 1,
                0,
                0,
                0,
                0
            );
            timer = setTimeout(() => {
                refresh();
                scheduleMidnight();
            }, nextMidnight.getTime() - now.getTime());
        };
        scheduleMidnight();
        return () => {
            document.removeEventListener(`visibilitychange`, onVisibility);
            window.removeEventListener(`focus`, refresh);
            clearTimeout(timer);
        };
    }, []);
    const currentYear = today.getFullYear();

    const mergedDisabled = React.useMemo((): Matcher | Matcher[] | undefined => {
        const futureDisabler: Matcher | undefined = disableFuture
            ? { after: today }
            : undefined;

        if (!futureDisabler) return disabled;
        if (!disabled) return futureDisabler;
        if (Array.isArray(disabled)) return [...disabled, futureDisabler];
        return [disabled, futureDisabler];
    }, [disabled, disableFuture, today]);

    const [internalMonth, setInternalMonth] = React.useState(
        () => monthProp ?? defaultMonth ?? new Date()
    );
    const currentMonth = monthProp ?? internalMonth;

    const handleMonthChange = React.useCallback(
        (newMonth: Date) => {
            setInternalMonth(newMonth);
            onMonthChangeProp?.(newMonth);
        },
        [onMonthChangeProp]
    );

    const [yearPickerOpen, setYearPickerOpen] = React.useState(false);
    const [decadeStart, setDecadeStart] = React.useState(
        () => Math.floor(currentMonth.getFullYear() / YEARS_PER_PAGE) * YEARS_PER_PAGE
    );

    const years = React.useMemo(
        () => Array.from({ length: YEARS_PER_PAGE }, (_, i) => decadeStart + i),
        [decadeStart]
    );

    // Focus management for the year-picker overlay (finding 134): the caption
    // year button that opened the picker gets hidden while it is open, so we
    // move focus into the dialog on open and restore it to the year button on
    // close (any close path — Escape, X, or picking a year).
    const yearButtonRef = React.useRef<HTMLButtonElement | null>(null);
    const dialogRef = React.useRef<HTMLDivElement>(null);
    const closeButtonRef = React.useRef<HTMLButtonElement>(null);
    const wasOpenRef = React.useRef(false);

    const handleYearClick = React.useCallback(() => {
        setDecadeStart(
            Math.floor(currentMonth.getFullYear() / YEARS_PER_PAGE) * YEARS_PER_PAGE
        );
        setYearPickerOpen(true);
    }, [currentMonth]);

    const handleYearSelect = (year: number) => {
        const newMonth = new Date(currentMonth);
        newMonth.setFullYear(year);
        handleMonthChange(newMonth);
        setYearPickerOpen(false);
    };

    const registerYearButton = React.useCallback(
        (el: HTMLButtonElement | null) => {
            yearButtonRef.current = el;
        },
        []
    );

    const captionContextValue = React.useMemo<CalendarCaptionContextValue>(
        () => ({ onYearClick: handleYearClick, registerYearButton, selectYearLabel }),
        [handleYearClick, registerYearButton, selectYearLabel]
    );

    React.useEffect(() => {
        if (yearPickerOpen) {
            wasOpenRef.current = true;
            // Prefer the current year's cell so keyboard users land in context;
            // fall back to the close button.
            const target =
                dialogRef.current?.querySelector<HTMLElement>(
                    `[data-current-year="true"]`
                ) ?? closeButtonRef.current;
            target?.focus();
        } else if (wasOpenRef.current) {
            wasOpenRef.current = false;
            yearButtonRef.current?.focus();
        }
    }, [yearPickerOpen]);

    // Close the year picker on Escape so there's a keyboard escape route
    // that doesn't change the selected year.
    React.useEffect(() => {
        if (!yearPickerOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === `Escape`) {
                e.preventDefault();
                e.stopPropagation();
                setYearPickerOpen(false);
            }
        };
        window.addEventListener(`keydown`, onKeyDown, { capture: true });
        return () =>
            window.removeEventListener(
                `keydown`,
                onKeyDown,
                { capture: true } as EventListenerOptions
            );
    }, [yearPickerOpen]);

    // Minimal focus trap: keep Tab / Shift+Tab cycling inside the overlay while
    // it is open. The underlying DayPicker is visibility:hidden, so its buttons
    // are already out of the tab order — this only guards the overlay's own
    // controls.
    const handleDialogKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
        if (e.key !== `Tab`) return;
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusable = Array.from(
            dialog.querySelectorAll<HTMLElement>(`button:not([disabled])`)
        ).filter((el) => el.offsetParent !== null);
        if (focusable.length === 0) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        const active = document.activeElement;
        if (e.shiftKey && active === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && active === last) {
            e.preventDefault();
            first.focus();
        }
    };

    return (
        <CalendarCaptionContext.Provider value={captionContextValue}>
            <div className={`relative`}>
                <DayPicker
                    showOutsideDays={showOutsideDays}
                    locale={resolvedLocale}
                    className={cn(
                        // `rounded-md` matches both the year-picker overlay
                        // below and any popover/card that wraps the calendar
                        // (Popover/Card use the same token), so the
                        // background carries the same corner radius as the
                        // surrounding chrome instead of squaring off inside
                        // a rounded wrapper.
                        `bg-background group/calendar rounded-md p-3 [--cell-size:2rem] [[data-slot=card-content]_&]:bg-transparent [[data-slot=popover-content]_&]:bg-transparent`,
                        String.raw`rtl:**:[.rdp-button\_next>svg]:rotate-180`,
                        String.raw`rtl:**:[.rdp-button\_previous>svg]:rotate-180`,
                        yearPickerOpen && `invisible`,
                        className
                    )}
                    captionLayout={captionLayout}
                    month={currentMonth}
                    onMonthChange={handleMonthChange}
                    disabled={mergedDisabled}
                    formatters={{
                        formatMonthDropdown: (date) =>
                            new Intl.DateTimeFormat(localeCode, {
                                month: `short`
                            }).format(date),
                        ...formatters
                    }}
                    classNames={{
                        root: cn(`w-fit`, defaultClassNames.root),
                        months: cn(
                            `relative flex flex-col gap-4 md:flex-row`,
                            defaultClassNames.months
                        ),
                        month: cn(`flex w-full flex-col gap-4`, defaultClassNames.month),
                        nav: cn(
                            `absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1`,
                            defaultClassNames.nav
                        ),
                        button_previous: cn(
                            buttonVariants({ variant: buttonVariant }),
                            `h-(--cell-size) w-(--cell-size) select-none p-0 aria-disabled:opacity-50`,
                            defaultClassNames.button_previous
                        ),
                        button_next: cn(
                            buttonVariants({ variant: buttonVariant }),
                            `h-(--cell-size) w-(--cell-size) select-none p-0 aria-disabled:opacity-50`,
                            defaultClassNames.button_next
                        ),
                        month_caption: cn(
                            `flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)`,
                            defaultClassNames.month_caption
                        ),
                        dropdowns: cn(
                            `flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-medium`,
                            defaultClassNames.dropdowns
                        ),
                        dropdown_root: cn(
                            `has-focus:border-ring border-input shadow-xs has-focus:ring-ring/50 has-focus:ring-[3px] relative rounded-md border`,
                            defaultClassNames.dropdown_root
                        ),
                        dropdown: cn(
                            `bg-popover absolute inset-0 opacity-0`,
                            defaultClassNames.dropdown
                        ),
                        caption_label: cn(
                            `relative z-10 select-none font-medium`,
                            captionLayout === `label`
                                ? `text-sm`
                                : `[&>svg]:text-muted-foreground flex h-8 items-center gap-1 rounded-md pl-2 pr-1 text-sm [&>svg]:size-3.5`,
                            defaultClassNames.caption_label
                        ),
                        weekdays: cn(`flex`, defaultClassNames.weekdays),
                        weekday: cn(
                            `text-muted-foreground flex-1 select-none rounded-md text-[0.8rem] font-normal`,
                            defaultClassNames.weekday
                        ),
                        week: cn(`mt-2 flex w-full`, defaultClassNames.week),
                        week_number_header: cn(
                            `w-(--cell-size) select-none`,
                            defaultClassNames.week_number_header
                        ),
                        week_number: cn(
                            `text-muted-foreground select-none text-[0.8rem]`,
                            defaultClassNames.week_number
                        ),
                        day: cn(
                            `group/day relative aspect-square h-full w-full select-none p-0 text-center [&:first-child[data-selected=true]_button]:rounded-l-md [&:last-child[data-selected=true]_button]:rounded-r-md`,
                            defaultClassNames.day
                        ),
                        range_start: cn(
                            `bg-accent rounded-l-md`,
                            defaultClassNames.range_start
                        ),
                        range_middle: cn(`rounded-none`, defaultClassNames.range_middle),
                        range_end: cn(`bg-accent rounded-r-md`, defaultClassNames.range_end),
                        today: cn(
                            `bg-accent text-accent-foreground rounded-md data-[selected=true]:rounded-none`,
                            defaultClassNames.today
                        ),
                        outside: cn(
                            `text-muted-foreground aria-selected:text-muted-foreground`,
                            defaultClassNames.outside
                        ),
                        disabled: cn(
                            `text-muted-foreground opacity-50`,
                            defaultClassNames.disabled
                        ),
                        hidden: cn(`invisible`, defaultClassNames.hidden),
                        ...classNames
                    }}
                    components={{
                        Root: CalendarRoot,
                        Chevron: CalendarChevron,
                        DayButton: CalendarDayButton,
                        PreviousMonthButton: CalendarNavButton,
                        NextMonthButton: CalendarNavButton,
                        WeekNumber: CalendarWeekNumber,
                        ...(captionLayout === `label` && {
                            CaptionLabel: CalendarCaptionLabel
                        }),
                        ...components
                    }}
                    {...props}
                />

                {yearPickerOpen && (
                    <div
                        ref={dialogRef}
                        role={`dialog`}
                        aria-modal={true}
                        aria-label={yearPickerLabel}
                        onKeyDown={handleDialogKeyDown}
                        className={`bg-popover absolute inset-0 z-10 flex flex-col items-center rounded-md p-3`}
                    >
                        <div
                            className={`mb-2 flex h-(--cell-size) w-full items-center justify-between gap-1`}
                        >
                            <Button
                                type={`button`}
                                variant={`ghost`}
                                size={`icon`}
                                onClick={() => setDecadeStart((d) => d - YEARS_PER_PAGE)}
                                aria-label={previousYearsLabel}
                                className={`h-(--cell-size) w-(--cell-size) p-0`}
                            >
                                <ChevronLeftIcon className={`size-4`} />
                            </Button>
                            <span className={`flex-1 text-center text-sm font-medium`}>
                                {decadeStart} &ndash; {decadeStart + YEARS_PER_PAGE - 1}
                            </span>
                            <Button
                                type={`button`}
                                variant={`ghost`}
                                size={`icon`}
                                onClick={() => setDecadeStart((d) => d + YEARS_PER_PAGE)}
                                aria-label={nextYearsLabel}
                                className={`h-(--cell-size) w-(--cell-size) p-0`}
                            >
                                <ChevronRightIcon className={`size-4`} />
                            </Button>
                            <Button
                                ref={closeButtonRef}
                                type={`button`}
                                variant={`ghost`}
                                size={`icon`}
                                onClick={() => setYearPickerOpen(false)}
                                aria-label={closeYearPickerLabel}
                                title={closeYearPickerLabel}
                                className={`h-(--cell-size) w-(--cell-size) p-0`}
                            >
                                <X className={`size-4`} />
                            </Button>
                        </div>
                        <div
                            className={`grid w-full flex-1 grid-cols-4 grid-rows-5 gap-1`}
                        >
                            {years.map((year) => {
                                const isFutureYear = disableFuture && year > currentYear;
                                const isCurrent = year === currentMonth.getFullYear();

                                return (
                                    <Button
                                        key={year}
                                        type={`button`}
                                        variant={isCurrent ? `default` : `ghost`}
                                        size={`sm`}
                                        onClick={() => handleYearSelect(year)}
                                        disabled={isFutureYear}
                                        data-current-year={isCurrent ? true : undefined}
                                        className={`h-full w-full text-sm`}
                                    >
                                        {year}
                                    </Button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        </CalendarCaptionContext.Provider>
    );
};

// Hoisted to module scope so its component identity is stable across every
// Calendar re-render. Inline component definitions here caused React to
// remount the entire DayPicker subtree (~42 buttons) on any re-render, which
// tore down the button DOM node mid-gesture — the exact race the pointerdown
// hack used to paper over (finding 154).
const CalendarRoot = ({ className, rootRef, ...rootProps }: RootProps) => {
    return (
        <div
            data-slot={`calendar`}
            ref={rootRef}
            className={cn(className)}
            {...rootProps}
        />
    );
};

const CalendarChevron = ({ className, orientation, ...chevProps }: ChevronProps) => {
    if (orientation === `left`) {
        return <ChevronLeftIcon className={cn(`size-4`, className)} {...chevProps} />;
    }
    if (orientation === `right`) {
        return <ChevronRightIcon className={cn(`size-4`, className)} {...chevProps} />;
    }
    return <ChevronDownIcon className={cn(`size-4`, className)} {...chevProps} />;
};

// `week` is metadata for building the cell, not a DOM attribute — destructure
// it out so it isn't spread onto the `<td>`.
const CalendarWeekNumber = ({ children, week: _week, ...weekProps }: WeekNumberProps) => {
    return (
        <td {...weekProps}>
            <div
                className={`flex size-(--cell-size) items-center justify-center text-center`}
            >
                {children}
            </div>
        </td>
    );
};

// Stable caption component. Reads the open-callback + focus-registration from
// context so its identity never changes (see CalendarRoot comment).
const CalendarCaptionLabel = ({
    children,
    className
}: {
    children?: React.ReactNode;
    className?: string;
}) => {
    const ctx = React.useContext(CalendarCaptionContext);
    const text = String(children);
    const yearMatch = text.match(/\d{4}/);

    if (!yearMatch || !ctx) {
        return <span className={className}>{children}</span>;
    }

    const parts = text.split(/(\d{4})/);
    return (
        <span className={className}>
            {parts[0]}
            <button
                ref={ctx.registerYearButton}
                type={`button`}
                onClick={ctx.onYearClick}
                aria-label={`${ctx.selectYearLabel} ${yearMatch[0]}`}
                className={`hover:text-primary cursor-pointer font-semibold underline decoration-dotted underline-offset-4`}
            >
                {yearMatch[0]}
            </button>
            {parts[2]}
        </span>
    );
};

const CalendarDayButton = ({
    className,
    day,
    modifiers,
    onClick,
    ...props
}: React.ComponentProps<typeof DayButton>) => {
    const defaultClassNames = getDefaultClassNames();

    const ref = React.useRef<HTMLButtonElement>(null);
    React.useEffect(() => {
        if (modifiers.focused) ref.current?.focus();
    }, [modifiers.focused]);

    // Mouse selection fires on pointerdown. This is load-bearing for
    // `<DateTimeRangePicker>`, whose DraggableDayButton intercepts pointerdown
    // in the capture phase to start an endpoint drag (and stopPropagation to
    // cancel selection) — a contract that only works if selection lives on
    // pointerdown.
    const handlePointerDown = React.useCallback(
        (e: React.PointerEvent<HTMLButtonElement>) => {
            if (e.button !== 0) return;
            onClick?.(e as unknown as React.MouseEvent<HTMLButtonElement>);
        },
        [onClick]
    );

    // Keyboard activation (Enter / Space) fires a native click with
    // `detail === 0` and no preceding pointerdown, so route it to selection
    // here. Mouse clicks (detail >= 1) already selected on pointerdown above,
    // so skip them to avoid double-firing (finding 133).
    const handleClick = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => {
            if (e.detail === 0) onClick?.(e);
        },
        [onClick]
    );

    return (
        <Button
            ref={ref}
            variant={`ghost`}
            size={`icon`}
            data-day={day.date.toLocaleDateString()}
            data-selected-single={
                modifiers.selected &&
                !modifiers.range_start &&
                !modifiers.range_end &&
                !modifiers.range_middle
            }
            data-range-start={modifiers.range_start}
            data-range-end={modifiers.range_end}
            data-range-middle={modifiers.range_middle}
            className={cn(
                `data-[selected-single=true]:bg-primary data-[selected-single=true]:text-primary-foreground data-[range-middle=true]:bg-accent data-[range-middle=true]:text-accent-foreground data-[range-start=true]:bg-primary data-[range-start=true]:text-primary-foreground data-[range-end=true]:bg-primary data-[range-end=true]:text-primary-foreground group-data-[focused=true]/day:border-ring group-data-[focused=true]/day:ring-ring/50 flex aspect-square h-auto w-full min-w-(--cell-size) flex-col gap-1 font-normal leading-none data-[range-end=true]:rounded-md data-[range-middle=true]:rounded-none data-[range-start=true]:rounded-md group-data-[focused=true]/day:relative group-data-[focused=true]/day:z-10 group-data-[focused=true]/day:ring-[3px] [&>span]:text-xs [&>span]:opacity-70`,
                defaultClassNames.day,
                className
            )}
            onPointerDown={handlePointerDown}
            onClick={handleClick}
            {...props}
        />
    );
};

// `react-day-picker` v10 types `PreviousMonthButton`/`NextMonthButton` as
// plain function components returning `Element` (not `ReactNode`), so a
// `forwardRef` here trips the slot type. We don't need ref forwarding —
// rdp never asks for the underlying ref — so a plain function component
// is the right shape and the simplest fix.
//
// With the DayPicker `components` now hoisted to stable module-scope
// identities (finding 154), the subtree no longer remounts on month change,
// so the native `click` event fires reliably — a plain `onClick` both
// registers the mouse click and gives keyboard users (Enter / Space)
// month navigation for free (finding 133).
const CalendarNavButton = ({
    children,
    ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) => {
    return (
        <button type={`button`} {...props}>
            {children}
        </button>
    );
};
CalendarNavButton.displayName = `CalendarNavButton`;

export { Calendar, CalendarDayButton };
