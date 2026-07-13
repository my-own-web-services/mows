import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Minus, Plus } from "lucide-react";
import {
    forwardRef,
    useCallback,
    useState,
    type CSSProperties,
    type FocusEvent,
    type KeyboardEvent
} from "react";

export interface NumberInputProps {
    readonly value: number | null;
    readonly onChange: (value: number | null) => void;
    readonly min?: number;
    readonly max?: number;
    readonly step?: number;
    /** `true` (default) restricts input to integer values. */
    readonly integerOnly?: boolean;
    /** Hide the inline `−` / `+` stepper buttons. */
    readonly hideStepper?: boolean;
    readonly placeholder?: string;
    readonly disabled?: boolean;
    readonly id?: string;
    readonly name?: string;
    readonly className?: string;
    readonly style?: CSSProperties;
    readonly inputClassName?: string;
    /** Aria-label, used when there is no visible <label htmlFor>. */
    readonly ariaLabel?: string;
}

const clamp = (
    value: number,
    min: number | undefined,
    max: number | undefined
): number => {
    const minBounded = typeof min === `number` ? Math.max(value, min) : value;
    return typeof max === `number` ? Math.min(minBounded, max) : minBounded;
};

/**
 * NumberInput — typed numeric input with min/max/step clamping and inline
 * `−` / `+` stepper buttons. Empty input value is communicated upstream as
 * `null` so callers can fall back to a server-side default.
 *
 * The placeholder is the right place to show "what gets used if you leave
 * this empty" — e.g. the supervisor's VM defaults.
 */
const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(
    (
        {
            value,
            onChange,
            min,
            max,
            step = 1,
            integerOnly = true,
            hideStepper = false,
            placeholder,
            disabled,
            id,
            name,
            className,
            style,
            inputClassName,
            ariaLabel
        },
        ref
    ) => {
        // While the field is focused we hold the raw keystrokes in a local
        // draft string. A fully value-derived input cannot represent
        // in-progress input like `-` or `1.` — React's controlled-input
        // restore snaps the DOM back to the last committed number, so `-5`
        // would type as `5` and (with `integerOnly={false}`) `1.5` would
        // collapse to `15`. The draft decouples the on-screen text from the
        // committed number until blur/Enter, mirroring SliderField's `draft`.
        const [draft, setDraft] = useState<string | null>(null);

        const committedString = value === null ? `` : String(value);
        // When editing, show the raw draft; otherwise mirror the prop so
        // external value changes (stepper, parent state) stay in sync.
        const stringValue = draft !== null ? draft : committedString;

        const parse = useCallback(
            (raw: string): number | null => {
                if (raw.trim() === ``) return null;
                const parsed = integerOnly ? parseInt(raw, 10) : parseFloat(raw);
                if (!Number.isFinite(parsed)) return null;
                return clamp(parsed, min, max);
            },
            [integerOnly, min, max]
        );

        const bump = (direction: 1 | -1, multiplier = 1) => {
            const base = value ?? (typeof min === `number` ? min : 0);
            const next = clamp(base + direction * step * multiplier, min, max);
            // Discard any in-progress draft so the bumped value is shown.
            setDraft(null);
            onChange(next);
        };

        const handleFocus = () => {
            setDraft(committedString);
        };

        const handleChange = (event: FocusEvent<HTMLInputElement>) => {
            const raw = event.currentTarget.value;
            setDraft(raw);
            if (raw.trim() === ``) {
                onChange(null);
                return;
            }
            // Propagate valid numbers as the user types, but do NOT clamp yet —
            // clamping mid-keystroke would fight the draft. Partial input like
            // `-` or `1.` parses to NaN and simply isn't committed until it
            // becomes a finite number; the draft keeps it visible meanwhile.
            const parsed = integerOnly ? parseInt(raw, 10) : parseFloat(raw);
            if (Number.isFinite(parsed)) onChange(parsed);
        };

        const commit = (raw: string) => {
            const next = parse(raw);
            // Drop the draft first so the input reflects the clamped/committed
            // value on the next render.
            setDraft(null);
            if (next !== value) onChange(next);
        };

        const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
            commit(event.currentTarget.value);
        };

        const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key === `Enter`) {
                commit(event.currentTarget.value);
                return;
            }
            // Keyboard parity with the pointer-only ±steppers: ArrowUp/ArrowDown
            // step by `step` (Shift ⇒ ×10), matching the spinbutton convention
            // native `type="number"` gives for free. `type="text"` has no
            // native stepping, so we drive the same clamped `bump()` the buttons
            // use. preventDefault stops the caret from jumping to line
            // start/end while stepping.
            if (event.key === `ArrowUp`) {
                event.preventDefault();
                bump(1, event.shiftKey ? 10 : 1);
            } else if (event.key === `ArrowDown`) {
                event.preventDefault();
                bump(-1, event.shiftKey ? 10 : 1);
            }
        };

        return (
            <div
                className={cn(`relative inline-flex w-full items-center`, className)}
                style={style}
            >
                <Input
                    ref={ref}
                    id={id}
                    name={name}
                    type={`text`}
                    inputMode={integerOnly ? `numeric` : `decimal`}
                    pattern={integerOnly ? `-?[0-9]*` : undefined}
                    role={`spinbutton`}
                    aria-label={ariaLabel}
                    // Convey the numeric bounds + current value to AT so
                    // keyboard users are not left to guess the min/max the
                    // stepper enforces. Omitted when unbounded.
                    aria-valuenow={value ?? undefined}
                    aria-valuemin={typeof min === `number` ? min : undefined}
                    aria-valuemax={typeof max === `number` ? max : undefined}
                    placeholder={placeholder}
                    value={stringValue}
                    disabled={disabled}
                    onFocus={handleFocus}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    onKeyDown={handleKeyDown}
                    className={cn(
                        hideStepper ? `` : `pr-16`,
                        `tabular-nums`,
                        inputClassName
                    )}
                />
                {!hideStepper && (
                    <div
                        className={`absolute inset-y-0 right-0 flex items-stretch`}
                        aria-hidden
                    >
                        <Button
                            type={`button`}
                            variant={`ghost`}
                            size={`icon-xs`}
                            tabIndex={-1}
                            disabled={
                                disabled ||
                                (typeof min === `number` &&
                                    value !== null &&
                                    value <= min)
                            }
                            onClick={() => bump(-1)}
                            className={`text-muted-foreground hover:text-foreground inline-flex h-auto w-7 rounded-none p-0`}
                        >
                            <Minus className={`size-3.5`} />
                        </Button>
                        <Button
                            type={`button`}
                            variant={`ghost`}
                            size={`icon-xs`}
                            tabIndex={-1}
                            disabled={
                                disabled ||
                                (typeof max === `number` &&
                                    value !== null &&
                                    value >= max)
                            }
                            onClick={() => bump(1)}
                            className={`text-muted-foreground hover:text-foreground inline-flex h-auto w-7 rounded-none p-0`}
                        >
                            <Plus className={`size-3.5`} />
                        </Button>
                    </div>
                )}
            </div>
        );
    }
);
NumberInput.displayName = `NumberInput`;

export default NumberInput;
