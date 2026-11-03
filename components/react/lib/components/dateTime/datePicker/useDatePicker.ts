import { formatDateOnly, parseDateString } from "@/lib/dateTimeUtils";
import * as React from "react";

/** Options for the `useDatePicker` hook. */
export interface UseDatePickerOptions {
    /** Controlled date value. Pass `undefined` for uncontrolled mode. */
    value?: Date;
    /** Initial date when uncontrolled. Ignored when `value` is provided. */
    defaultValue?: Date;
    /** Called when the date changes (controlled or uncontrolled). */
    onChange?: (date: Date | undefined) => void;
}

/**
 * Inline validation error for the text input. `invalid` means the typed
 * text could not be parsed into a date. `null` means the field is valid.
 */
export type DatePickerInputError = `invalid`;

/** Return value of `useDatePicker`. */
export interface UseDatePickerReturn {
    date: Date | undefined;
    inputValue: string;
    isDirty: boolean;
    /** Set when `confirmInput` fails to parse the typed text; cleared on the
     *  next edit or a successful confirm. */
    inputError: DatePickerInputError | null;
    month: Date;
    isOpen: boolean;
    setDate: (date: Date | undefined) => void;
    setInputValue: (value: string) => void;
    confirmInput: () => void;
    clear: () => void;
    setMonth: (month: Date) => void;
    setIsOpen: (open: boolean) => void;
    handleCalendarSelect: (date: Date | undefined) => void;
}

/**
 * Date-only sibling of `useDateTimePicker`: keeps a text input and a calendar
 * in sync around a single calendar day (time-of-day is always zeroed). Unlike
 * the date-time hook it never carries hours/minutes and exposes an explicit
 * `clear` for optional fields.
 */
export const useDatePicker = (
    options: UseDatePickerOptions
): UseDatePickerReturn => {
    const { value: controlledValue, defaultValue, onChange } = options;

    const isControlled = controlledValue !== undefined;

    const [internalDate, setInternalDate] = React.useState<Date | undefined>(
        defaultValue
    );
    const date = isControlled ? controlledValue : internalDate;

    const [inputValue, setInputValue] = React.useState(
        date ? formatDateOnly(date) : ``
    );
    const [isDirty, setIsDirty] = React.useState(false);
    const [inputError, setInputError] =
        React.useState<DatePickerInputError | null>(null);
    const [month, setMonth] = React.useState(date ?? new Date());
    const [isOpen, setIsOpen] = React.useState(false);

    const updateDate = React.useCallback(
        (newDate: Date | undefined) => {
            if (!isControlled) {
                setInternalDate(newDate);
            }
            onChange?.(newDate);
        },
        [isControlled, onChange]
    );

    const syncInputFromDate = React.useCallback((d: Date | undefined) => {
        setInputValue(d ? formatDateOnly(d) : ``);
        setIsDirty(false);
        setInputError(null);
    }, []);

    // Sync input when the controlled value changes externally. Compare by
    // timestamp, not reference (a parent deriving `value={new Date(ms)}` in
    // render produces a fresh instance every render), and skip while the field
    // is dirty so a re-render never clobbers an in-progress edit. Mirrors
    // useDateTimePicker's resync contract.
    const prevControlledRef = React.useRef(controlledValue);
    React.useEffect(() => {
        if (!isControlled) {
            prevControlledRef.current = controlledValue;
            return;
        }
        const prevTime = prevControlledRef.current?.getTime();
        const nextTime = controlledValue?.getTime();
        if (prevTime === nextTime) return;
        if (isDirty) return;
        syncInputFromDate(controlledValue);
        if (controlledValue) {
            setMonth(controlledValue);
        }
        prevControlledRef.current = controlledValue;
    }, [controlledValue, isControlled, isDirty, syncInputFromDate]);

    const handleSetInputValue = (val: string) => {
        setInputValue(val);
        setIsDirty(true);
        // Any edit clears a stale error; it is re-validated on the next confirm.
        setInputError(null);
    };

    const confirmInput = () => {
        if (!isDirty) return;
        // An empty field clears the value silently — an intentional "no date"
        // for optional fields, not a parse error.
        if (inputValue.trim() === ``) {
            updateDate(undefined);
            syncInputFromDate(undefined);
            return;
        }
        const parsed = parseDateString(inputValue);
        if (parsed) {
            updateDate(parsed);
            setMonth(parsed);
            syncInputFromDate(parsed);
        } else {
            // Keep the user's typed text so they can correct it in place, and
            // surface a translated inline error instead of silently reverting.
            setInputError(`invalid`);
        }
    };

    const clear = () => {
        updateDate(undefined);
        syncInputFromDate(undefined);
    };

    const handleCalendarSelect = (selectedDate: Date | undefined) => {
        if (!selectedDate) return;
        const newDate = new Date(selectedDate);
        newDate.setHours(0, 0, 0, 0);
        updateDate(newDate);
        setMonth(newDate);
        syncInputFromDate(newDate);
    };

    const setDateExposed = (d: Date | undefined) => {
        updateDate(d);
        syncInputFromDate(d);
        if (d) setMonth(d);
    };

    return {
        date,
        inputValue,
        isDirty,
        inputError,
        month,
        isOpen,
        setDate: setDateExposed,
        setInputValue: handleSetInputValue,
        confirmInput,
        clear,
        setMonth,
        setIsOpen,
        handleCalendarSelect
    };
};
