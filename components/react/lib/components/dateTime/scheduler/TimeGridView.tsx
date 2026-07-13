/** Time-grid view shared by `week` (7 day columns) and `day` (1 column):
 *  an hour ruler, an all-day band, overlap-packed event blocks, a live
 *  now-indicator, and click-to-add on empty space. */

import {
    useEffect,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent as ReactKeyboardEvent,
    type MouseEvent,
    type PointerEvent as ReactPointerEvent
} from "react";

import { ChevronDown, ChevronUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

import {
    addDays,
    byStartThenLength,
    dayKey,
    eventOnDay,
    getDateTimeFormat,
    gridDays,
    isSameDay,
    startOfDay
} from "./calendarMath";
import { computeMove } from "./dragMath";
import { eventAccent, eventTint, eventTintStrong } from "./eventStyle";
import { layoutDayEvents, offsetToMinutes } from "./eventLayout";
import type { SchedulerStrings } from "./strings";
import type { MoveChange, ScheduleItem, SchedulerView, SlotInfo, WeekStart } from "./types";

/** Wall-clock minutes from midnight for a Date (DST-safe: derived from the
 *  local hour/minute components, not a `getTime()` delta, so a 10:00 event
 *  reports 600 even on a 23h spring-forward day). */
const minutesOfDay = (d: Date): number => d.getHours() * 60 + d.getMinutes();

/** Wall-clock `Date` on `day` at `totalMinutes` past midnight (DST-aware:
 *  the minute overflow normalises on the local wall clock, so the result is
 *  the instant the clock reads that time on `day`). */
const atMinutesOfDay = (day: Date, totalMinutes: number): Date =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, totalMinutes);

const HOUR_PX = 48;

export interface TimeGridViewProps {
    view: Extract<SchedulerView, `week` | `day`>;
    date: Date;
    events: ScheduleItem[];
    locale: string;
    strings: SchedulerStrings;
    weekStartsOn: WeekStart;
    minHour: number;
    maxHour: number;
    slotMinutes: number;
    nowIndicator: boolean;
    onSelectItem?: (event: ScheduleItem) => void;
    onSelectSlot?: (slot: SlotInfo) => void;
    onSelectDay?: (day: Date) => void;
    onItemMove?: (event: ScheduleItem, change: MoveChange) => void;
}

const TimeGridView = ({
    view,
    date,
    events,
    locale,
    strings,
    weekStartsOn,
    minHour,
    maxHour,
    slotMinutes,
    nowIndicator,
    onSelectItem,
    onSelectSlot,
    onSelectDay,
    onItemMove
}: TimeGridViewProps) => {
    const days = gridDays(view, date, weekStartsOn);
    const hours = Array.from({ length: maxHour - minHour }, (_, i) => minHour + i);
    const totalMins = (maxHour - minHour) * 60;
    const bodyHeight = (maxHour - minHour) * HOUR_PX;

    // The today-highlight and the now-indicator must advance over wall-clock
    // time, not freeze at first render: a calendar left open would otherwise
    // show a stale now-line (minutes-to-hours behind) and keep today's ring on
    // yesterday's column past midnight. Re-tick `now` on the next whole minute,
    // then every minute, and clean the timers up on unmount. Only run the timer
    // when the live indicator is actually wanted.
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        if (!nowIndicator) {
            return;
        }
        let intervalId: ReturnType<typeof setInterval> | undefined;
        const msToNextMinute = 60_000 - (Date.now() % 60_000);
        const alignId = setTimeout(() => {
            setNow(new Date());
            intervalId = setInterval(() => setNow(new Date()), 60_000);
        }, msToNextMinute);
        return () => {
            clearTimeout(alignId);
            if (intervalId !== undefined) {
                clearInterval(intervalId);
            }
        };
    }, [nowIndicator]);
    const today = now;

    const bodyRef = useRef<HTMLDivElement>(null);

    // The day-header + all-day rows live OUTSIDE the vertical scroll, so when
    // the body shows a scrollbar its day columns are narrower than theirs.
    // Measure the scrollbar width and reserve it on those rows so every column
    // lines up across the whole grid.
    const [scrollbarWidth, setScrollbarWidth] = useState(0);
    useEffect(() => {
        const el = bodyRef.current;
        if (!el) {
            return;
        }
        const measure = () => setScrollbarWidth(el.offsetWidth - el.clientWidth);
        measure();
        if (typeof ResizeObserver === `undefined`) {
            return;
        }
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [days.length, hours.length]);

    // Open near the working day rather than midnight, but never past an
    // event the user is looking at.
    useEffect(() => {
        const el = bodyRef.current;
        if (!el) {
            return;
        }
        const firstStart = events
            .filter((e) => !e.allDay && days.some((d) => isSameDay(d, e.start)))
            .map((e) => e.start.getHours())
            .sort((a, b) => a - b)[0];
        const targetHour = Math.max(minHour, Math.min(firstStart ?? 8, 8));
        el.scrollTop = (targetHour - minHour) * HOUR_PX;
        // Only re-run when the focused range changes, not on every event tick.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dayKey(days[0]), view]);

    const hourLabel = (h: number): string =>
        getDateTimeFormat(locale, { hour: `numeric` }).format(new Date(2021, 0, 1, h));

    const selectSlot = (day: Date, e: MouseEvent<HTMLElement>) => {
        // Keyboard (Enter/Space) and other synthetic activations arrive with
        // `detail === 0` and no pointer coordinates — `clientY` would be 0, so
        // a coordinate-derived time silently lands every slot at minHour. For
        // those, fall back to a sensible default hour (start of the working
        // day, clamped to the visible window) and announce the chosen time so
        // a keyboard / switch user knows what the "add here" affordance created.
        const keyboard = e.detail === 0;
        let mins: number;
        if (keyboard) {
            const defaultHour = Math.max(minHour, Math.min(9, maxHour - 1));
            mins = (defaultHour - minHour) * 60;
        } else {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientY - rect.top) / rect.height;
            mins = offsetToMinutes(ratio, minHour, maxHour, slotMinutes);
        }
        const start = atMinutesOfDay(day, minHour * 60 + mins);
        onSelectSlot?.({
            start,
            end: new Date(start.getTime() + slotMinutes * 60_000),
            allDay: false,
            view
        });
        if (keyboard) {
            setMoveAnnouncement(
                `${strings.addEvent}: ${getDateTimeFormat(locale, {
                    weekday: `short`,
                    hour: `numeric`,
                    minute: `2-digit`
                }).format(start)}`
            );
        }
    };

    // --- drag-to-reschedule (only items with `editable` + an onItemMove) ---
    const gridRef = useRef<HTMLDivElement>(null);
    const [drag, setDrag] = useState<{
        event: ScheduleItem;
        grabOffsetMin: number;
        colIndex: number;
        preview: MoveChange;
    } | null>(null);
    // Mirror the live drag into a ref so the window-listener effect can read the
    // latest value without listing `drag` in its deps (which re-attached the
    // pointermove/pointerup listeners on every move).
    const dragRef = useRef<typeof drag>(null);
    // Mirror in an effect, not the render body: React 19 forbids ref writes
    // during render (a discarded/concurrent or StrictMode double render would
    // otherwise leave the ref pointing at state that never committed).
    useEffect(() => {
        dragRef.current = drag;
    }, [drag]);
    // True once a drag actually moves, so the click that fires on pointerup is
    // swallowed instead of selecting the item.
    const movedRef = useRef(false);
    // Visually-hidden announcement of a keyboard reschedule's new time.
    const [moveAnnouncement, setMoveAnnouncement] = useState(``);

    // Keyboard reschedule for editable items: Arrow Up/Down nudge the start by
    // one slot; in week view Arrow Left/Right shift by a day. Keeps drag-to-move
    // reachable for keyboard / switch users and announces the new time.
    const nudgeItem = (event: ScheduleItem, e: ReactKeyboardEvent<HTMLElement>) => {
        if (!onItemMove || !event.editable || event.disabled) {
            return;
        }
        const slotMs = slotMinutes * 60_000;
        let moved: Date;
        if (e.key === `ArrowUp`) {
            moved = new Date(event.start.getTime() - slotMs);
        } else if (e.key === `ArrowDown`) {
            moved = new Date(event.start.getTime() + slotMs);
        } else if (view === `week` && e.key === `ArrowLeft`) {
            // addDays shifts the wall clock by a calendar day (DST-aware) rather
            // than a fixed 86_400_000 ms, which would move the wall-clock time
            // by an hour across a DST boundary.
            moved = addDays(event.start, -1);
        } else if (view === `week` && e.key === `ArrowRight`) {
            moved = addDays(event.start, 1);
        } else {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        const durationMs = event.end.getTime() - event.start.getTime();
        // Clamp the start within the target day's visible window, using
        // wall-clock instants for the window bounds so the clamp stays correct
        // on a DST-transition day.
        const movedDay = startOfDay(moved);
        const windowStart = atMinutesOfDay(movedDay, minHour * 60).getTime();
        const windowEnd = atMinutesOfDay(movedDay, maxHour * 60).getTime();
        const clamped = Math.max(windowStart, Math.min(moved.getTime(), windowEnd - durationMs));
        const start = new Date(clamped);
        const end = new Date(clamped + durationMs);
        onItemMove(event, { start, end });
        setMoveAnnouncement(
            `${event.title}: ${getDateTimeFormat(locale, {
                weekday: `short`,
                hour: `numeric`,
                minute: `2-digit`
            }).format(start)}`
        );
    };

    const pointerToGrid = (clientX: number, clientY: number) => {
        const el = gridRef.current;
        if (!el) {
            return null;
        }
        const rect = el.getBoundingClientRect();
        const colWidth = rect.width / days.length;
        const colIndex = Math.max(
            0,
            Math.min(days.length - 1, Math.floor((clientX - rect.left) / colWidth))
        );
        const mins = ((clientY - rect.top) / rect.height) * totalMins + minHour * 60;
        return { colIndex, mins };
    };

    const startDrag = (event: ScheduleItem, e: ReactPointerEvent<HTMLElement>) => {
        if (!onItemMove || !event.editable || event.disabled) {
            return;
        }
        // Only the primary button of the primary pointer starts a drag. Without
        // this, right-/middle-click (button 1/2) and secondary touch points
        // begin a drag; on platforms whose context menu opens on pointerdown the
        // matching pointerup is swallowed, leaving the drag stuck and committing
        // an unintended reschedule on the next release.
        if (!e.isPrimary || e.button !== 0) {
            return;
        }
        const at = pointerToGrid(e.clientX, e.clientY);
        if (!at) {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        // preventDefault on pointerdown also cancels the browser's default
        // click-to-focus in Chromium/Safari, which would break the natural
        // "click an event, then Arrow-key to nudge it" flow (the keyboard
        // reschedule only fires while the block is focused). Restore focus
        // explicitly so a plain click still lands focus on the block.
        e.currentTarget.focus();
        movedRef.current = false;
        setDrag({
            event,
            grabOffsetMin: at.mins - minutesOfDay(event.start),
            colIndex: at.colIndex,
            preview: { start: event.start, end: event.end }
        });
    };

    const isDragging = drag !== null;
    useEffect(() => {
        if (!isDragging) {
            return;
        }
        const onMove = (e: PointerEvent) => {
            const d = dragRef.current;
            if (!d) {
                return;
            }
            const at = pointerToGrid(e.clientX, e.clientY);
            if (!at) {
                return;
            }
            const preview = computeMove(
                d.event,
                days[at.colIndex],
                at.mins,
                d.grabOffsetMin,
                slotMinutes,
                minHour,
                maxHour
            );
            if (
                at.colIndex !== d.colIndex ||
                preview.start.getTime() !== d.preview.start.getTime()
            ) {
                movedRef.current = true;
            }
            setDrag((cur) => (cur ? { ...cur, colIndex: at.colIndex, preview } : cur));
        };
        const onUp = () => {
            const d = dragRef.current;
            if (d && movedRef.current) {
                onItemMove?.(d.event, d.preview);
            }
            setDrag(null);
            // Safety net: clear the swallow flag if no click follows (the moved
            // item may have re-rendered away before the click could fire).
            window.setTimeout(() => {
                movedRef.current = false;
            }, 0);
        };
        // Abandon the drag WITHOUT committing when the pointer stream is
        // cancelled (palm rejection, device rotation, browser gesture, tab
        // switch mid-drag) or the user presses Escape. Otherwise the drag state
        // sticks and the next pointerup anywhere commits a reschedule the user
        // never confirmed.
        const cancelDrag = () => {
            movedRef.current = false;
            setDrag(null);
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === `Escape`) {
                cancelDrag();
            }
        };
        window.addEventListener(`pointermove`, onMove);
        window.addEventListener(`pointerup`, onUp);
        window.addEventListener(`pointercancel`, cancelDrag);
        window.addEventListener(`keydown`, onKeyDown);
        return () => {
            window.removeEventListener(`pointermove`, onMove);
            window.removeEventListener(`pointerup`, onUp);
            window.removeEventListener(`pointercancel`, cancelDrag);
            window.removeEventListener(`keydown`, onKeyDown);
        };
        // Attach once per drag session (gated on whether a drag is active); the
        // handlers read live state via dragRef so they need not list `drag`.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isDragging, slotMinutes, minHour, maxHour, onItemMove]);

    // Pack each day's events once per data change instead of re-running the
    // O(events) filter + column packing for all columns on every render — which
    // otherwise fired on each drag `pointermove`. `days` is a fresh array each
    // render, so key on the stable day-range instead of its identity.
    const rangeKey = dayKey(days[0]);
    const dayLayouts = useMemo(() => {
        const map = new Map<string, ReturnType<typeof layoutDayEvents>>();
        for (const day of days) {
            map.set(
                dayKey(day),
                layoutDayEvents(
                    events.filter((e) => eventOnDay(e, day)),
                    day,
                    minHour,
                    maxHour
                )
            );
        }
        return map;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [events, rangeKey, days.length, minHour, maxHour]);

    const gridCols = { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` };

    return (
        <div className={`flex min-h-0 flex-1 flex-col`}>
            {/* Announces keyboard-reschedule results to assistive tech. */}
            <span className={`sr-only`} role={`status`} aria-live={`polite`}>
                {moveAnnouncement}
            </span>
            {/* Day headers */}
            <div
                className={`flex border-b border-border`}
                style={{ paddingRight: scrollbarWidth }}
            >
                <div className={`w-14 shrink-0`} />
                <div className={`grid flex-1`} style={gridCols}>
                    {days.map((day) => {
                        const isToday = isSameDay(day, today);
                        return (
                            <Button
                                key={dayKey(day)}
                                variant={`ghost`}
                                onClick={() => onSelectDay?.(day)}
                                className={cn(
                                    `flex h-auto flex-col gap-0 rounded-none border-l border-border py-1.5`
                                )}
                            >
                                <span className={`text-xs uppercase text-muted-foreground`}>
                                    {getDateTimeFormat(locale, { weekday: `short` }).format(day)}
                                </span>
                                <span
                                    className={cn(
                                        `flex size-7 items-center justify-center rounded-full text-sm tabular-nums`,
                                        isToday
                                            ? `bg-primary font-semibold text-primary-foreground`
                                            : `text-foreground`
                                    )}
                                >
                                    {day.getDate()}
                                </span>
                            </Button>
                        );
                    })}
                </div>
            </div>

            {/* All-day band */}
            <div
                className={`flex border-b border-border`}
                style={{ paddingRight: scrollbarWidth }}
            >
                <div className={`flex w-14 shrink-0 items-start justify-end px-1 py-1`}>
                    <span className={`text-[10px] leading-tight text-muted-foreground`}>
                        {strings.allDay}
                    </span>
                </div>
                {/* Cap the all-day band so a day stacked with holidays / multi-day
                    bookings scrolls inside a fixed ~3-row height instead of pushing
                    the scrollable hour grid out of the viewport. */}
                <ScrollArea className={`min-h-7 max-h-[5.5rem] flex-1`}>
                    <div className={`grid`} style={gridCols}>
                    {days.map((day) => {
                        const allDay = events
                            .filter((e) => e.allDay && eventOnDay(e, day))
                            .sort(byStartThenLength);
                        return (
                            <div
                                key={dayKey(day)}
                                className={`flex flex-col gap-0.5 border-l border-border p-0.5`}
                            >
                                {allDay.map((event) => (
                                    <Button
                                        key={event.id}
                                        variant={`ghost`}
                                        disabled={event.disabled}
                                        onClick={() => onSelectItem?.(event)}
                                        style={{ backgroundColor: eventTint(event.color) }}
                                        className={cn(
                                            `h-5 w-full justify-start truncate rounded-sm px-1`,
                                            `text-left text-xs font-medium text-foreground hover:brightness-95`
                                        )}
                                    >
                                        <span className={`truncate`}>{event.title}</span>
                                    </Button>
                                ))}
                            </div>
                        );
                    })}
                    </div>
                </ScrollArea>
            </div>

            {/* Scrollable time grid */}
            <div ref={bodyRef} className={`relative min-h-0 flex-1 overflow-y-auto`}>
                <div className={`flex`} style={{ height: bodyHeight }}>
                    {/* Hour ruler */}
                    <div className={`w-14 shrink-0`}>
                        {hours.map((h) => (
                            <div key={h} className={`relative`} style={{ height: HOUR_PX }}>
                                <span
                                    className={`absolute right-1 -top-2 text-[10px] tabular-nums text-muted-foreground`}
                                >
                                    {h === minHour ? `` : hourLabel(h)}
                                </span>
                            </div>
                        ))}
                    </div>
                    {/* Day columns */}
                    <div ref={gridRef} className={`relative grid flex-1`} style={gridCols}>
                        {days.map((day) => {
                            const positioned = dayLayouts.get(dayKey(day)) ?? [];
                            const isToday = isSameDay(day, today);
                            const nowMins =
                                (today.getHours() * 60 + today.getMinutes()) - minHour * 60;
                            const showNow =
                                nowIndicator && isToday && nowMins >= 0 && nowMins <= totalMins;

                            return (
                                <div key={dayKey(day)} className={`relative border-l border-border`}>
                                    {hours.map((h) => (
                                        <div
                                            key={h}
                                            className={`absolute inset-x-0 border-t border-border/60`}
                                            style={{ top: (h - minHour) * HOUR_PX }}
                                        />
                                    ))}
                                    <Button
                                        variant={`ghost`}
                                        onClick={(e) => selectSlot(day, e)}
                                        aria-label={`${strings.addEvent} – ${getDateTimeFormat(locale, {
                                            weekday: `long`,
                                            day: `numeric`,
                                            month: `long`,
                                            year: `numeric`
                                        }).format(day)}`}
                                        className={`absolute inset-0 h-full w-full rounded-none p-0 hover:bg-accent/20`}
                                    />
                                    {positioned.map(({ event, topPct, heightPct, leftPct, widthPct, clippedStart, clippedEnd }) => {
                                        const durationMin =
                                            (event.end.getTime() - event.start.getTime()) / 60_000;
                                        // A ~40-minute block (≈32px at 48px/h) is too short for
                                        // a stacked title + time, so render one compact line.
                                        const compactBlock = durationMin < 45;
                                        const time = getDateTimeFormat(locale, {
                                            hour: `numeric`,
                                            minute: `2-digit`
                                        }).format(event.start);
                                        const draggable = Boolean(event.editable && onItemMove);
                                        return (
                                            <Button
                                                key={event.id}
                                                variant={`ghost`}
                                                disabled={event.disabled}
                                                onPointerDown={
                                                    draggable ? (e) => startDrag(event, e) : undefined
                                                }
                                                onKeyDown={
                                                    draggable ? (e) => nudgeItem(event, e) : undefined
                                                }
                                                aria-keyshortcuts={
                                                    draggable
                                                        ? view === `week`
                                                            ? `ArrowUp ArrowDown ArrowLeft ArrowRight`
                                                            : `ArrowUp ArrowDown`
                                                        : undefined
                                                }
                                                onClick={() => {
                                                    if (movedRef.current) {
                                                        movedRef.current = false;
                                                        return;
                                                    }
                                                    onSelectItem?.(event);
                                                }}
                                                title={event.title}
                                                style={{
                                                    top: `${topPct}%`,
                                                    height: `${heightPct}%`,
                                                    left: `${leftPct}%`,
                                                    width: `calc(${widthPct}% - 2px)`,
                                                    minHeight: 18,
                                                    touchAction: draggable ? `none` : undefined,
                                                    backgroundColor: eventTintStrong(event.color),
                                                    boxShadow: `inset 3px 0 0 0 ${eventAccent(event.color)}`
                                                }}
                                                className={cn(
                                                    `absolute flex w-full flex-col items-start gap-0 overflow-hidden`,
                                                    `rounded-[5px] py-0.5 pr-1 pl-2 text-left leading-tight`,
                                                    // Flatten the clipped edge so an event cut off by
                                                    // minHour/maxHour reads as "continues past the
                                                    // window" rather than a block that starts/ends there.
                                                    clippedStart && `rounded-t-none`,
                                                    clippedEnd && `rounded-b-none`,
                                                    `hover:brightness-[0.97]`,
                                                    draggable && `cursor-grab active:cursor-grabbing`,
                                                    drag?.event.id === event.id && `opacity-40`
                                                )}
                                            >
                                                {clippedStart && (
                                                    <ChevronUp
                                                        aria-hidden
                                                        className={`pointer-events-none absolute inset-x-0 top-0 mx-auto size-3 text-foreground/60`}
                                                    />
                                                )}
                                                {compactBlock ? (
                                                    <span className={`w-full truncate text-[11px] font-medium text-foreground`}>
                                                        <span className={`tabular-nums opacity-70`}>{time}</span>{` `}
                                                        {event.title}
                                                    </span>
                                                ) : (
                                                    <>
                                                        <span className={`w-full truncate text-xs font-medium text-foreground`}>
                                                            {event.title}
                                                        </span>
                                                        <span className={`w-full truncate text-[10px] tabular-nums text-foreground/70`}>
                                                            {time}
                                                        </span>
                                                        {event.location && (
                                                            <span className={`w-full truncate text-[10px] text-foreground/60`}>
                                                                {event.location}
                                                            </span>
                                                        )}
                                                    </>
                                                )}
                                                {clippedEnd && (
                                                    <ChevronDown
                                                        aria-hidden
                                                        className={`pointer-events-none absolute inset-x-0 bottom-0 mx-auto size-3 text-foreground/60`}
                                                    />
                                                )}
                                            </Button>
                                        );
                                    })}
                                    {showNow && (
                                        <div
                                            className={`pointer-events-none absolute inset-x-0 z-10 flex items-center`}
                                            style={{ top: `${(nowMins / totalMins) * 100}%` }}
                                        >
                                            <span className={`size-2 -ml-1 rounded-full bg-destructive`} />
                                            <span className={`h-px flex-1 bg-destructive`} />
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                        {drag && (
                            <div
                                className={cn(
                                    `pointer-events-none absolute z-30 overflow-hidden rounded-[5px]`,
                                    `ring-2 ring-primary`
                                )}
                                style={{
                                    left: `${(drag.colIndex / days.length) * 100}%`,
                                    width: `${100 / days.length}%`,
                                    top: `${((minutesOfDay(drag.preview.start) - minHour * 60) / totalMins) * 100}%`,
                                    height: `${(((drag.preview.end.getTime() - drag.preview.start.getTime()) / 60_000) / totalMins) * 100}%`,
                                    minHeight: 18,
                                    backgroundColor: eventTintStrong(drag.event.color),
                                    boxShadow: `inset 3px 0 0 0 ${eventAccent(drag.event.color)}`
                                }}
                            >
                                <span className={`block truncate py-0.5 pl-2 text-[11px] font-medium text-foreground`}>
                                    <span className={`tabular-nums opacity-70`}>
                                        {getDateTimeFormat(locale, {
                                            hour: `numeric`,
                                            minute: `2-digit`
                                        }).format(drag.preview.start)}
                                    </span>{` `}
                                    {drag.event.title}
                                </span>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TimeGridView;
