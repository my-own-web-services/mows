import type { ChatStrings } from "./types";

interface DateDividerProps {
    readonly date: Date;
    /** BCP-47 locale for the full-date fallback; browser default when unset. */
    readonly locale?: string;
    readonly strings: Pick<ChatStrings, `today` | `yesterday`>;
}

const startOfDay = (d: Date): number => {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

const formatDate = (
    date: Date,
    strings: Pick<ChatStrings, `today` | `yesterday`>,
    locale?: string
): string => {
    const now = new Date();
    const today = startOfDay(now);
    const yesterday = today - 86_400_000;
    const target = startOfDay(date);
    if (target === today) return strings.today;
    if (target === yesterday) return strings.yesterday;
    return date.toLocaleDateString(locale, {
        weekday: `long`,
        year: `numeric`,
        month: `long`,
        day: `numeric`
    });
};

const DateDivider = (props: DateDividerProps) => {
    const label = formatDate(props.date, props.strings, props.locale);
    return (
        // The divider sits directly inside the message list (role="list"), whose
        // required children are `listitem`/`group` only — a bare role="separator"
        // here fails aria-required-children. So the outer element is a listitem
        // (a valid list child) labelled with the date; the decorative rules are
        // hidden from assistive tech.
        <div
            role={`listitem`}
            aria-label={label}
            data-testid={`chat-date-divider`}
            className={`flex items-center gap-3 px-4 pt-4 pb-2`}
        >
            <div aria-hidden={true} className={`bg-border h-px flex-1`} />
            <span
                aria-hidden={true}
                className={`text-muted-foreground text-xs font-medium tracking-wide uppercase`}
            >
                {label}
            </span>
            <div aria-hidden={true} className={`bg-border h-px flex-1`} />
        </div>
    );
};

export default DateDivider;
