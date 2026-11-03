import {
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupInput
} from "@/components/ui/input-group";
import { MowsContext } from "@/lib/mowsContext/MowsContext";
import { cn } from "@/lib/utils";
import { CalendarIcon, CheckIcon, XIcon } from "lucide-react";
import * as React from "react";

/** Props for the `DateTimeInput` component. */
export interface DateTimeInputProps {
    /** The current text input value. */
    value: string;
    /** Called when the text input changes. */
    onChange: (value: string) => void;
    /** Called when the user confirms the input (Enter key or checkmark click). */
    onConfirm: () => void;
    /**
     * Called when the calendar icon button is activated. `viaKeyboard` is
     * `true` when the activation came from the keyboard (Enter/Space) so the
     * parent can move focus into the popover.
     */
    onCalendarClick: (viaKeyboard?: boolean) => void;
    /** Called when the input itself is clicked (used to open the calendar). */
    onInputClick?: () => void;
    /**
     * Called when the user requests opening the calendar from the keyboard
     * while the text input is focused (ArrowDown / Alt+ArrowDown — the
     * standard combobox-with-calendar opener).
     */
    onOpen?: () => void;
    /** Whether the input value has been modified since last sync. */
    isDirty: boolean;
    /** Placeholder text for the input. */
    placeholder?: string;
    /** Disables the input and buttons. */
    disabled?: boolean;
    /** Additional CSS class. */
    className?: string;
    /** Accessible label for the input. */
    [`aria-label`]?: string;
    /** Hide the calendar icon button (used when a sibling input already exposes one). */
    hideCalendarButton?: boolean;
    /**
     * Translated inline validation message. When set, it renders below the
     * input in `text-destructive` and the input is marked `aria-invalid` and
     * wired to the message via `aria-describedby` so screen readers announce
     * it. Pass `undefined` for the valid state.
     */
    error?: string;
    /**
     * When provided (and the field is non-empty), renders an inline-end clear
     * button that calls this. Used by optional date fields where an empty value
     * is a valid "no date" state. Omit to hide the clear affordance entirely.
     */
    onClear?: () => void;
    /** Accessible label for the clear button (required when `onClear` is set). */
    clearLabel?: string;
}

const DateTimeInput = React.forwardRef<HTMLDivElement, DateTimeInputProps>(
    (
        {
            value,
            onChange,
            onConfirm,
            onCalendarClick,
            onInputClick,
            onOpen,
            isDirty,
            placeholder,
            disabled,
            className,
            [`aria-label`]: ariaLabel,
            hideCalendarButton,
            error,
            onClear,
            clearLabel
        },
        ref
    ) => {
        const t = React.useContext(MowsContext)?.t.dateTimePicker;
        const errorId = React.useId();
        const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
            if (e.key === `Enter` && isDirty) {
                e.preventDefault();
                onConfirm();
                return;
            }
            // Standard combobox opener: ArrowDown (or Alt+ArrowDown) opens the
            // calendar popover. Plain ArrowDown does nothing useful in a
            // single-line text field, so it is safe to repurpose here.
            if (e.key === `ArrowDown` && !disabled) {
                e.preventDefault();
                onOpen?.();
            }
        };

        return (
            <div ref={ref} className={cn(`DateTimeInput`, className)}>
            <InputGroup>
                {!hideCalendarButton && (
                    <InputGroupAddon>
                        <InputGroupButton
                            size={`icon-sm`}
                            variant={`ghost`}
                            onPointerDown={(e) => {
                                if (e.button !== 0) return;
                                // Toggle on pointer-down so it fires in the same
                                // tick as Radix's dismissable-layer close,
                                // avoiding a close-then-reopen race.
                                // preventDefault keeps focus in the text input.
                                e.preventDefault();
                                onCalendarClick();
                            }}
                            onClick={(e) => {
                                // Keyboard activation (Enter/Space) fires a click
                                // with detail === 0; pointer activation is already
                                // handled in onPointerDown, so ignore it here to
                                // avoid a double toggle.
                                if (e.detail !== 0) return;
                                onCalendarClick(true);
                            }}
                            disabled={disabled}
                            aria-label={t?.openCalendar ?? `Open calendar`}
                        >
                            <CalendarIcon />
                        </InputGroupButton>
                    </InputGroupAddon>
                )}
                <InputGroupInput
                    type={`text`}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onKeyDown={handleKeyDown}
                    onClick={onInputClick}
                    placeholder={placeholder}
                    disabled={disabled}
                    aria-label={ariaLabel}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    className={`font-mono text-sm`}
                />
                {isDirty && (
                    <InputGroupAddon align={`inline-end`}>
                        <InputGroupButton
                            size={`icon-sm`}
                            variant={`ghost`}
                            onClick={onConfirm}
                            disabled={disabled}
                            aria-label={t?.confirmInput ?? `Confirm date input`}
                        >
                            <CheckIcon />
                        </InputGroupButton>
                    </InputGroupAddon>
                )}
                {!isDirty && onClear && value.trim() !== `` && (
                    <InputGroupAddon align={`inline-end`}>
                        <InputGroupButton
                            size={`icon-sm`}
                            variant={`ghost`}
                            // Clear on pointer-down (before the input can steal
                            // focus / reopen the popover) and keep focus in the
                            // field so keyboard flow is uninterrupted.
                            onPointerDown={(e) => {
                                if (e.button !== 0) return;
                                e.preventDefault();
                                onClear();
                            }}
                            onClick={(e) => {
                                if (e.detail !== 0) return;
                                onClear();
                            }}
                            disabled={disabled}
                            aria-label={clearLabel ?? `Clear date`}
                        >
                            <XIcon />
                        </InputGroupButton>
                    </InputGroupAddon>
                )}
            </InputGroup>
            {error && (
                <p
                    id={errorId}
                    role={`alert`}
                    className={`text-destructive mt-1 text-xs`}
                >
                    {error}
                </p>
            )}
            </div>
        );
    }
);

DateTimeInput.displayName = `DateTimeInput`;

export default DateTimeInput;
export { DateTimeInput };
