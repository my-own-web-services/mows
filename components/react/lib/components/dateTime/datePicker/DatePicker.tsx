import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import DateTimeInput from "@/components/dateTime/dateTimePicker/DateTimeInput";
import { getDatePlaceholder } from "@/lib/dateTimeUtils";
import { MowsContext } from "@/lib/mowsContext/MowsContext";
import { cn } from "@/lib/utils";
import { useContext, useRef } from "react";
import { useDatePicker } from "./useDatePicker";

/** Props for the `DatePicker` component. */
export interface DatePickerProps {
    /** Controlled date value. Omit for uncontrolled mode. */
    value?: Date;
    /** Initial date when uncontrolled. */
    defaultValue?: Date;
    /** Called when the date changes. Fires with `undefined` when cleared. */
    onChange?: (date: Date | undefined) => void;
    /**
     * When `true`, shows an inline clear button once a date is set and lets an
     * emptied text field commit as "no date" (`onChange(undefined)`). Use for
     * optional date fields. Defaults to `false`.
     */
    clearable?: boolean;
    /** Custom placeholder for the text input. Defaults to `yyyy-MM-dd`. */
    placeholder?: string;
    /** Disables the entire picker. */
    disabled?: boolean;
    /** Prevents selecting dates in the future. */
    disableFuture?: boolean;
    /** Additional CSS class for the root element. */
    className?: string;
    /** Accessible label for the text input (overrides the localized default). */
    [`aria-label`]?: string;
}

/**
 * Date-only picker: a text input paired with a `<Calendar>` in a `<Popover>`.
 * It is the date-only sibling of `<DateTimePicker>` — no time-of-day column,
 * values are always a clean calendar day at local midnight, and an optional
 * `clearable` affordance lets optional fields return to "no date".
 */
const DatePicker = ({
    value,
    defaultValue,
    onChange,
    clearable = false,
    placeholder,
    disabled,
    disableFuture,
    className,
    [`aria-label`]: ariaLabelProp
}: DatePickerProps) => {
    const mowsContext = useContext(MowsContext);
    const t = mowsContext?.t.datePicker;
    const picker = useDatePicker({ value, defaultValue, onChange });

    const formatPlaceholder = placeholder ?? getDatePlaceholder();

    const inputErrorText = picker.inputError
        ? (t?.errors.invalidInput ?? `Enter a valid date`)
        : undefined;

    // When the popover is opened from the keyboard we let Radix move focus into
    // the calendar; when opened by clicking the input we keep focus in the text
    // field (see `onOpenAutoFocus` below). Mirrors DateTimePicker.
    const keyboardOpenRef = useRef(false);
    const openViaKeyboard = () => {
        keyboardOpenRef.current = true;
        picker.setIsOpen(true);
    };

    return (
        <Popover open={picker.isOpen} onOpenChange={picker.setIsOpen}>
            <PopoverAnchor asChild={true}>
                <DateTimeInput
                    value={picker.inputValue}
                    onChange={picker.setInputValue}
                    onConfirm={picker.confirmInput}
                    onCalendarClick={(viaKeyboard) => {
                        if (viaKeyboard && !picker.isOpen) {
                            keyboardOpenRef.current = true;
                        }
                        picker.setIsOpen(!picker.isOpen);
                    }}
                    onInputClick={() => picker.setIsOpen(true)}
                    onOpen={openViaKeyboard}
                    isDirty={picker.isDirty}
                    placeholder={formatPlaceholder}
                    disabled={disabled}
                    error={inputErrorText}
                    onClear={clearable ? picker.clear : undefined}
                    clearLabel={t?.clearDate ?? `Clear date`}
                    className={cn(`w-full`, className)}
                    aria-label={ariaLabelProp ?? t?.ariaLabel ?? `Date`}
                />
            </PopoverAnchor>
            <PopoverContent
                className={`max-h-[var(--radix-popover-content-available-height)] w-auto overflow-y-auto p-0`}
                align={`start`}
                onOpenAutoFocus={(e) => {
                    // Keep focus in the text input when opened by pointer, but
                    // let focus move into the calendar when opened via keyboard
                    // so keyboard users land inside the popover.
                    if (!keyboardOpenRef.current) e.preventDefault();
                    keyboardOpenRef.current = false;
                }}
            >
                <Calendar
                    mode={`single`}
                    selected={picker.date}
                    onSelect={(d) => {
                        picker.handleCalendarSelect(d);
                        // A date-only pick is complete on selection — close the
                        // popover (there is no time column left to interact with).
                        if (d) picker.setIsOpen(false);
                    }}
                    month={picker.month}
                    onMonthChange={picker.setMonth}
                    disabled={disabled ? () => true : undefined}
                    disableFuture={disableFuture}
                />
            </PopoverContent>
        </Popover>
    );
};

export default DatePicker;
export { DatePicker };
