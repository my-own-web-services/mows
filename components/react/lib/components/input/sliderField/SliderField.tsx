import * as React from "react";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

export interface SliderFieldProps {
    /** Label shown above the slider. */
    readonly label?: string;
    /** Current value (controlled). */
    readonly value: number;
    /** Called with the next value on slider drag, value-field scrub, or text edit. */
    readonly onChange: (value: number) => void;
    readonly min?: number;
    readonly max?: number;
    readonly step?: number;
    /** Double-clicking the slider OR the value field resets to this value. */
    readonly resetValue?: number;
    /** Format the value for display (e.g. `(v) => (v >= 0 ? "+" : "") + v.toFixed(2)`). */
    readonly format?: (value: number) => string;
    /** Parse typed text back to a number; return null to reject. Defaults to `parseFloat`. */
    readonly parse?: (text: string) => number | null;
    /** Value change per pixel dragged horizontally on the value field. Defaults to `step`. */
    readonly scrubStep?: number;
    readonly disabled?: boolean;
    readonly className?: string;
    /** aria-label for the slider when `label` is omitted. */
    readonly ariaLabel?: string;
}

/** Round `v` to the nearest `step` and clamp to `[min, max]`, avoiding float drift. */
const quantize = (v: number, min: number, max: number, step: number): number => {
    const snapped = step > 0 ? Math.round(v / step) * step : v;
    const clamped = Math.min(max, Math.max(min, snapped));
    // Kill binary-float noise (e.g. 0.30000000000000004) to the step's precision.
    const decimals = step > 0 && step < 1 ? Math.ceil(-Math.log10(step)) : 0;
    return Number(clamped.toFixed(Math.min(decimals, 10)));
};

/**
 * A labelled slider with a Lightroom/Photoshop-style value field. The label sits
 * ABOVE a full-width slider, and the value on the right is BOTH:
 *  - **editable** — click it to type an exact value (Enter / blur commits, Esc cancels), and
 *  - **scrubbable** — drag left/right over it to change the value (Photoshop "scrubby slider").
 * Double-clicking the slider or the value field resets to `resetValue`.
 */
export const SliderField = React.forwardRef<HTMLDivElement, SliderFieldProps>(
    (
        {
            label,
            value,
            onChange,
            min = 0,
            max = 1,
            step = 0.01,
            resetValue,
            format,
            parse,
            scrubStep,
            disabled,
            className,
            ariaLabel,
        },
        ref
    ) => {
        const [editing, setEditing] = React.useState(false);
        const [draft, setDraft] = React.useState(``);
        const inputRef = React.useRef<HTMLInputElement>(null);
        const labelId = React.useId();
        // The value field is named by the visible label (so it does not need its own
        // aria-label, which would otherwise collide with the slider's name).
        const valueNameProps =
            label != null
                ? { "aria-labelledby": labelId }
                : { "aria-label": ariaLabel ?? `value` };
        // Scrub gesture bookkeeping (refs so the move handler reads fresh values).
        const scrub = React.useRef<{ startX: number; startValue: number; moved: boolean } | null>(null);

        const display = format ? format(value) : String(value);
        const emit = (v: number) => onChange(quantize(v, min, max, step));

        // ── Value-field scrub (drag) + click-to-edit ────────────────────────────
        const onValuePointerDown = (e: React.PointerEvent<HTMLSpanElement>) => {
            if (disabled || editing || e.button !== 0) return;
            (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            scrub.current = { startX: e.clientX, startValue: value, moved: false };
        };
        const onValuePointerMove = (e: React.PointerEvent<HTMLSpanElement>) => {
            const s = scrub.current;
            if (!s) return;
            // A buttonless move means the primary button was released outside
            // this element (e.g. a `pointercancel` swallowed the `pointerup`),
            // so the scrub ref is stale — clear it and bail rather than
            // scrubbing the value on a plain hover.
            if (e.buttons === 0) {
                scrub.current = null;
                return;
            }
            const dx = e.clientX - s.startX;
            if (!s.moved && Math.abs(dx) < 3) return; // tolerate a click
            s.moved = true;
            // Fine control with Shift (Photoshop convention).
            const perPx = (scrubStep ?? step) * (e.shiftKey ? 0.2 : 1);
            emit(s.startValue + dx * perPx);
        };
        const onValuePointerUp = (e: React.PointerEvent<HTMLSpanElement>) => {
            const s = scrub.current;
            scrub.current = null;
            (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
            if (s && !s.moved && !disabled) {
                // A click (no drag) → enter edit mode.
                setDraft(display);
                setEditing(true);
            }
        };
        // A gesture that ends with `pointercancel` (touch scroll takeover, pen
        // leaving the range) or a lost pointer capture never fires `pointerup`,
        // so clear the scrub ref here too — otherwise it stays set and later
        // buttonless moves would scrub the value while merely hovering.
        const onValuePointerCancel = () => {
            scrub.current = null;
        };

        const commit = () => {
            const raw = parse ? parse(draft) : Number.parseFloat(draft);
            if (raw != null && Number.isFinite(raw)) emit(raw);
            setEditing(false);
        };

        React.useEffect(() => {
            if (editing && inputRef.current) {
                inputRef.current.focus();
                inputRef.current.select();
            }
        }, [editing]);

        return (
            <div ref={ref} className={cn(`flex flex-col gap-1`, className)}>
                <div className={`flex min-w-0 items-baseline justify-between gap-2`}>
                    {label != null && (
                        <span id={labelId} className={`truncate text-xs text-muted-foreground`}>
                            {label}
                        </span>
                    )}
                    {editing ? (
                        <Input
                            ref={inputRef}
                            type={`text`}
                            inputMode={`decimal`}
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onBlur={commit}
                            onKeyDown={(e) => {
                                if (e.key === `Enter`) commit();
                                else if (e.key === `Escape`) setEditing(false);
                            }}
                            // Same box footprint as the display span below
                            // (`w-16` width, `px-1 py-0` padding, `text-xs`,
                            // 1px border) so the click-to-edit swap is
                            // geometrically invisible — no width jump, no
                            // clipped value.
                            className={`h-auto w-16 shrink-0 rounded border-input bg-background px-1 py-0 text-right text-xs tabular-nums shadow-none`}
                            {...valueNameProps}
                        />
                    ) : (
                        <span
                            role={`spinbutton`}
                            {...valueNameProps}
                            aria-valuenow={value}
                            aria-valuemin={min}
                            aria-valuemax={max}
                            tabIndex={disabled ? -1 : 0}
                            onPointerDown={onValuePointerDown}
                            onPointerMove={onValuePointerMove}
                            onPointerUp={onValuePointerUp}
                            onPointerCancel={onValuePointerCancel}
                            onLostPointerCapture={onValuePointerCancel}
                            onDoubleClick={() => resetValue !== undefined && emit(resetValue)}
                            onKeyDown={(e) => {
                                if (e.key === `ArrowUp` || e.key === `ArrowRight`) emit(value + step);
                                else if (e.key === `ArrowDown` || e.key === `ArrowLeft`) emit(value - step);
                                else if (e.key === `Enter`) {
                                    setDraft(display);
                                    setEditing(true);
                                }
                            }}
                            data-testid={`slider-field-value`}
                            className={cn(
                                // `border border-transparent` reserves the SAME box as the edit
                                // <Input> (which has a 1px border), and the identical `w-16`
                                // fixed width means clicking to edit does not change the field's
                                // width or nudge the slider below it (no layout shift, no clipped
                                // value on the swap).
                                `w-16 cursor-ew-resize truncate border border-transparent py-0 text-right text-xs tabular-nums text-foreground/80 select-none`,
                                `rounded px-1 hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none`,
                                disabled && `pointer-events-none opacity-50`
                            )}
                        >
                            {display}
                        </span>
                    )}
                </div>
                <Slider
                    min={min}
                    max={max}
                    step={step}
                    value={[value]}
                    resetValue={resetValue !== undefined ? [resetValue] : undefined}
                    onValueChange={([v]) => emit(v)}
                    disabled={disabled}
                    // Name the slider THUMB (the role="slider" element) with EXACTLY ONE
                    // mechanism, mirroring `valueNameProps` above: when a visible `label`
                    // exists, name via `aria-labelledby` (and omit `aria-label`, which
                    // would be dead weight since labelledby always wins); otherwise fall
                    // back to `aria-label`. Emitting both is redundant and contradicts
                    // this intent.
                    aria-label={label != null ? undefined : ariaLabel}
                    aria-labelledby={label != null ? labelId : undefined}
                    className={`w-full`}
                />
            </div>
        );
    }
);
SliderField.displayName = `SliderField`;
