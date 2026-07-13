/** Month grid. Empty space in a day cell is a full-cell "add here" button
 *  sitting *behind* the event chips (the content layer is pointer-events-none
 *  so clicks fall through to it, while each chip re-enables pointer events) —
 *  that keeps every interactive surface a real library Button. */

import { useEffect, useMemo, useState } from "react";
import { addDays, startOfDay } from "date-fns";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

import {
    byStartThenLength,
    dayKey,
    eventOnDay,
    getDateTimeFormat,
    isSameDay,
    isSameMonth,
    monthMatrix,
    timeLabel,
    weekdayHeadings
} from "./calendarMath";
import { eventAccent, eventTint } from "./eventStyle";
import type { SchedulerStrings } from "./strings";
import type { ScheduleItem, SlotInfo, WeekStart } from "./types";

export interface MonthViewProps {
    date: Date;
    events: ScheduleItem[];
    locale: string;
    strings: SchedulerStrings;
    weekStartsOn: WeekStart;
    /** Max chips before "+N more". */
    maxPerCell?: number;
    onSelectItem?: (event: ScheduleItem) => void;
    onSelectSlot?: (slot: SlotInfo) => void;
    onShowMore?: (day: Date) => void;
}

const MonthView = ({
    date,
    events,
    locale,
    strings,
    weekStartsOn,
    maxPerCell = 3,
    onSelectItem,
    onSelectSlot,
    onShowMore
}: MonthViewProps) => {
    const weeks = monthMatrix(date, weekStartsOn);
    const headings = weekdayHeadings(locale, weekStartsOn);

    // The today-highlight must roll over at midnight rather than freeze at the
    // render that mounted the calendar. Re-tick on the next local midnight (the
    // only boundary a day-granularity highlight can change on) and clean up on
    // unmount, so a month view left open past midnight moves the ring forward.
    const [today, setToday] = useState(() => new Date());
    useEffect(() => {
        const nextMidnight = addDays(startOfDay(today), 1).getTime();
        const timeoutId = setTimeout(() => setToday(new Date()), nextMidnight - Date.now());
        return () => clearTimeout(timeoutId);
    }, [today]);

    // Bucket events per day once instead of filtering the whole array in each of
    // the ~42 cells on every render. Keyed on the stable month range.
    const eventsByDay = useMemo(() => {
        const map = new Map<string, ScheduleItem[]>();
        for (const day of weeks.flat()) {
            map.set(
                dayKey(day),
                events.filter((e) => eventOnDay(e, day)).sort(byStartThenLength)
            );
        }
        return map;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [events, date.getFullYear(), date.getMonth(), weekStartsOn]);

    const slotFor = (day: Date): SlotInfo => {
        const start = startOfDay(day);
        // Next midnight via addDays (DST-aware) — `+ 86_400_000` would land on
        // 23:00 / 01:00 on a DST-transition day instead of the next midnight.
        return { start, end: addDays(start, 1), allDay: true, view: `month` };
    };

    return (
        <div className={`flex min-h-0 flex-1 flex-col`}>
            <div className={`grid grid-cols-7 border-b border-border`}>
                {headings.map((h, i) => (
                    <div
                        key={i}
                        className={`px-2 py-1.5 text-center text-xs font-medium text-muted-foreground`}
                    >
                        {h}
                    </div>
                ))}
            </div>
            {/* Wrap the weeks grid in a scroll container so a 6-week month at
                the component's own minimum height (30rem) scrolls instead of
                crushing each `min-h-24` cell below its content — which made
                rows overlap and hid the "+N more" affordance. Rows keep a 6rem
                floor and grow to fill (1fr) when there is room. */}
            <ScrollArea className={`min-h-0 flex-1`} viewportClassName={`[&>div]:h-full`}>
                <div
                    className={`grid h-full min-h-full grid-cols-7`}
                    style={{ gridTemplateRows: `repeat(${weeks.length}, minmax(6rem, 1fr))` }}
                >
                    {weeks.flat().map((day) => {
                    const inMonth = isSameMonth(day, date);
                    const isToday = isSameDay(day, today);
                    const dayEvents = eventsByDay.get(dayKey(day)) ?? [];
                    const shown = dayEvents.slice(0, maxPerCell);
                    const overflow = dayEvents.length - shown.length;

                    return (
                        <div
                            key={dayKey(day)}
                            className={cn(
                                `relative min-h-24 border-r border-b border-border`,
                                !inMonth && `bg-muted/30`
                            )}
                        >
                            <Button
                                variant={`ghost`}
                                onClick={() => onSelectSlot?.(slotFor(day))}
                                aria-label={`${strings.addEvent} – ${getDateTimeFormat(locale, {
                                    weekday: `long`,
                                    day: `numeric`,
                                    month: `long`,
                                    year: `numeric`
                                }).format(day)}`}
                                className={cn(
                                    `absolute inset-0 h-full w-full rounded-none p-0`,
                                    `hover:bg-accent/40`
                                )}
                            />
                            <div className={`pointer-events-none relative flex h-full flex-col gap-0.5 p-1`}>
                                <div className={`flex justify-end`}>
                                    <span
                                        className={cn(
                                            `flex size-6 items-center justify-center rounded-full text-xs tabular-nums`,
                                            isToday && `bg-primary font-semibold text-primary-foreground`,
                                            !isToday && inMonth && `text-foreground`,
                                            !isToday && !inMonth && `text-muted-foreground`
                                        )}
                                    >
                                        {day.getDate()}
                                    </span>
                                </div>
                                <div className={`flex min-h-0 flex-col gap-0.5 overflow-hidden`}>
                                    {shown.map((event) => (
                                        <Button
                                            key={event.id}
                                            variant={`ghost`}
                                            disabled={event.disabled}
                                            onClick={() => onSelectItem?.(event)}
                                            style={{ backgroundColor: eventTint(event.color) }}
                                            className={cn(
                                                `pointer-events-auto flex h-5 w-full min-w-0 items-center gap-1`,
                                                `justify-start rounded-sm px-1 text-left text-xs font-medium`,
                                                `text-foreground hover:brightness-95`
                                            )}
                                        >
                                            <span
                                                className={`h-2.5 w-1 shrink-0 rounded-full`}
                                                style={{ backgroundColor: eventAccent(event.color) }}
                                            />
                                            {!event.allDay && (
                                                <span className={`shrink-0 tabular-nums opacity-70`}>
                                                    {timeLabel(event.start, locale)}
                                                </span>
                                            )}
                                            <span className={`truncate`}>{event.title}</span>
                                        </Button>
                                    ))}
                                    {overflow > 0 && (
                                        <Button
                                            variant={`ghost`}
                                            onClick={() => onShowMore?.(day)}
                                            className={cn(
                                                `pointer-events-auto h-5 w-full justify-start rounded-sm px-1`,
                                                `text-xs font-medium text-muted-foreground hover:text-foreground`
                                            )}
                                        >
                                            {strings.moreEvents.replace(`{count}`, `${overflow}`)}
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
                </div>
            </ScrollArea>
        </div>
    );
};

export default MonthView;
