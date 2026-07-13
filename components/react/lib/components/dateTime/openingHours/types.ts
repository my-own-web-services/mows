/**
 * Type-only module for the opening-hours feature. It deliberately contains
 * **no runtime code** — every helper that pulls in the `opening_hours`
 * library (a ~750KB dependency that bundles suncalc) lives in `parse.ts`,
 * so importing these types stays free (`import type` erases at build time)
 * and the chunk boundary matches the semantics of the file name.
 */

/**
 * Visual tone of the live "status" line. `open` is the calm, positive
 * state, `closingSoon` is the urgent warning state, `closed` is the
 * neutral / muted state. Callers can map tones to their own design
 * tokens via the component's `toneClassName` prop if they want to opt
 * out of the built-in semantic colours.
 */
export type OpeningHoursTone = `open` | `closingSoon` | `closed`;

/**
 * Live status for an opening-hours value at a given moment, shaped
 * for direct rendering. Produced by `buildOpeningHoursStatus`; the
 * `headline` is the bold label, the optional `detail` is the dimmer
 * trailing fragment, and `tone` is the colour bucket.
 */
export interface OpeningHoursStatus {
    readonly tone: OpeningHoursTone;
    readonly headline: string;
    readonly detail?: string;
}

export interface OpeningHoursInterval {
    /** Inclusive start of the open window, clamped to the day boundary. */
    readonly from: Date;
    /** Exclusive end of the open window, clamped to the day boundary. */
    readonly to: Date;
    /** `HH:mm` rendering of `from` in the active locale. */
    readonly fromLabel: string;
    /** `HH:mm` rendering of `to` in the active locale; midnight reads
     *  as `24:00` when the rule crosses into the next day. */
    readonly toLabel: string;
}

export interface OpeningHoursDay {
    /** Short weekday label, e.g. `Mon`, `Mo`, `Lun`. */
    readonly label: string;
    /** Full weekday label, e.g. `Monday`, `Montag`. Useful for
     *  accessibility hints and tooltips. */
    readonly longLabel: string;
    /** Midnight-aligned start of the day the row represents. */
    readonly date: Date;
    /** True when the row corresponds to the same calendar day as the
     *  reference `now` used to build the week. */
    readonly isToday: boolean;
    /** Open intervals during the day, clamped to its boundaries. */
    readonly intervals: ReadonlyArray<OpeningHoursInterval>;
}

export type OpeningHoursWeek = ReadonlyArray<OpeningHoursDay>;

/**
 * Combined parsed shape. Pass directly via the component's `schedule`
 * prop when you want to keep parsing out of the render path (e.g. for
 * SSR, batched fetches, or testing).
 */
export interface OpeningHoursSchedule {
    readonly status: OpeningHoursStatus | null;
    readonly week: OpeningHoursWeek;
}

/**
 * Translation strings for the visible chrome. Placeholders use
 * `{name}` syntax and are substituted at render time so the strings
 * stay plain data (and translators can reorder them freely).
 *
 *  | Key              | Placeholders          | Notes |
 *  |------------------|-----------------------|-------|
 *  | open             | —                     | Bold headline when open |
 *  | closed           | —                     | Bold headline when closed |
 *  | closingSoon      | —                     | Headline when < 60 min remain |
 *  | alwaysOpen       | —                     | Headline for `24/7` rules |
 *  | closesAt         | {time}                | "closes at 18:00" |
 *  | closesOnDay      | {weekday}, {time}     | "closes Saturday at 18:00" |
 *  | closingInMinutes | {count}, {unit}, {time} | "in 5 minutes (at 18:00)" |
 *  | opensAt          | {time}                | "opens at 09:00" |
 *  | opensTomorrow    | {time}                | "opens tomorrow at 09:00" |
 *  | opensOnDay       | {weekday}, {time}     | "opens Monday at 09:00" |
 *  | minute / minutes | —                     | singular / plural unit |
 *  | closedDay        | —                     | placeholder when a day has no intervals |
 *  | scheduleLabel    | —                     | aria-label / heading for the week table |
 */
export interface OpeningHoursStrings {
    readonly open: string;
    readonly closed: string;
    readonly closingSoon: string;
    readonly alwaysOpen: string;
    readonly closesAt: string;
    readonly closesOnDay: string;
    readonly closingInMinutes: string;
    readonly opensAt: string;
    readonly opensTomorrow: string;
    readonly opensOnDay: string;
    readonly minute: string;
    readonly minutes: string;
    readonly closedDay: string;
    readonly scheduleLabel: string;
}

/**
 * Visual variants. `full` shows the status pill and the 7-day table,
 * `status` only the live status line, `week` only the table. Use
 * `inline` for a single-row layout that omits the table entirely and
 * pads the status to flow with surrounding prose.
 */
export type OpeningHoursVariant = `full` | `status` | `week` | `inline`;
