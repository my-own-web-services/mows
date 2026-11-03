import { describe, expect, it } from "vitest";
import {
    formatDateOnly,
    formatDateTime,
    getDateFormatString,
    getDatePlaceholder,
    getFormatString,
    getPlaceholder,
    parseDateString,
    parseDateTimeString
} from "./dateTimeUtils";

describe(`dateTimeUtils`, () => {
    describe(`getFormatString`, () => {
        it(`returns 24h without seconds`, () => {
            expect(getFormatString({ timeFormat: `24h`, showSeconds: false })).toBe(
                `yyyy-MM-dd HH:mm`
            );
        });
        it(`returns 24h with seconds`, () => {
            expect(getFormatString({ timeFormat: `24h`, showSeconds: true })).toBe(
                `yyyy-MM-dd HH:mm:ss`
            );
        });
        it(`returns 12h without seconds`, () => {
            expect(getFormatString({ timeFormat: `12h`, showSeconds: false })).toBe(
                `yyyy-MM-dd hh:mm a`
            );
        });
        it(`returns 12h with seconds`, () => {
            expect(getFormatString({ timeFormat: `12h`, showSeconds: true })).toBe(
                `yyyy-MM-dd hh:mm:ss a`
            );
        });
    });

    describe(`getPlaceholder`, () => {
        it(`returns 24h placeholder`, () => {
            expect(getPlaceholder({ timeFormat: `24h`, showSeconds: false })).toBe(
                `yyyy-MM-dd HH:mm`
            );
        });
        it(`returns 12h placeholder with AM/PM`, () => {
            expect(getPlaceholder({ timeFormat: `12h`, showSeconds: false })).toBe(
                `yyyy-MM-dd hh:mm AM/PM`
            );
        });
    });

    describe(`formatDateTime / parseDateTimeString roundtrip`, () => {
        it(`24h roundtrips`, () => {
            const opts = { timeFormat: `24h` as const, showSeconds: false };
            const date = new Date(2026, 4, 9, 14, 35);
            const formatted = formatDateTime(date, opts);
            const parsed = parseDateTimeString(formatted, opts, new Date());
            expect(parsed?.getFullYear()).toBe(2026);
            expect(parsed?.getMonth()).toBe(4);
            expect(parsed?.getDate()).toBe(9);
            expect(parsed?.getHours()).toBe(14);
            expect(parsed?.getMinutes()).toBe(35);
        });
        it(`returns null for invalid input`, () => {
            const parsed = parseDateTimeString(
                `not a date`,
                { timeFormat: `24h`, showSeconds: false },
                new Date()
            );
            expect(parsed).toBeNull();
        });
    });

    describe(`date-only helpers`, () => {
        it(`getDateFormatString / getDatePlaceholder are the ISO calendar date`, () => {
            expect(getDateFormatString()).toBe(`yyyy-MM-dd`);
            expect(getDatePlaceholder()).toBe(`yyyy-MM-dd`);
        });

        it(`formatDateOnly drops the time part`, () => {
            expect(formatDateOnly(new Date(2026, 4, 9, 14, 35, 12))).toBe(
                `2026-05-09`
            );
        });

        it(`parseDateString returns a midnight date`, () => {
            const parsed = parseDateString(`2026-05-09`);
            expect(parsed?.getFullYear()).toBe(2026);
            expect(parsed?.getMonth()).toBe(4);
            expect(parsed?.getDate()).toBe(9);
            expect(parsed?.getHours()).toBe(0);
            expect(parsed?.getMinutes()).toBe(0);
            expect(parsed?.getSeconds()).toBe(0);
        });

        it(`parseDateString ignores the reference instant's time-of-day`, () => {
            const parsed = parseDateString(`2026-05-09`, new Date(2020, 0, 1, 23, 59, 59));
            expect(parsed?.getHours()).toBe(0);
            expect(parsed?.getDate()).toBe(9);
        });

        it(`parseDateString returns null for invalid input`, () => {
            expect(parseDateString(`not a date`)).toBeNull();
            expect(parseDateString(`2026-13-40`)).toBeNull();
        });

        it(`formatDateOnly / parseDateString roundtrip`, () => {
            const formatted = formatDateOnly(new Date(2026, 11, 31, 8, 0));
            const parsed = parseDateString(formatted);
            expect(formatDateOnly(parsed!)).toBe(`2026-12-31`);
        });
    });
});
