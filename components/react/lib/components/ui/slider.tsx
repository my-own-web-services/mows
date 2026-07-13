import * as SliderPrimitive from "@radix-ui/react-slider";
import * as React from "react";

import { cn } from "@/lib/utils";

type SliderProps = React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> & {
    /**
     * Double-clicking the slider — or pressing Delete / Backspace while a thumb
     * is focused — resets it to this value (Lightroom-style — the classic gesture
     * for clearing a slider back to its neutral default). Falls back to
     * `defaultValue` when omitted; requires a controlled `onValueChange`.
     */
    resetValue?: number | number[];
    /**
     * Accessible name for each thumb of a multi-thumb (range) slider, in thumb
     * order. The Thumb IS the `role="slider"` element, so without this a range
     * slider falls back to Radix's hardcoded English "Minimum"/"Maximum" names.
     * Pass translated names, e.g. `thumbLabels={[t.priceFrom, t.priceTo]}`.
     * Ignored for single-thumb sliders (they are named via `aria-label` /
     * `aria-labelledby`).
     */
    thumbLabels?: string[];
};

const Slider = React.forwardRef<React.ElementRef<typeof SliderPrimitive.Root>, SliderProps>(
    (
        {
            className,
            value,
            defaultValue,
            resetValue,
            thumbLabels,
            onValueChange,
            onDoubleClick,
            onKeyDown,
            disabled,
            min = 0,
            max = 100,
            "aria-label": ariaLabel,
            "aria-labelledby": ariaLabelledBy,
            "aria-valuetext": ariaValueText,
            ...props
        },
        ref
    ) => {
        // Radix renders one thumb per entry in the values array; map either the
        // controlled `value` or the `defaultValue` to thumbs so range sliders
        // (two-handle) work without callers having to render their own thumbs.
        const thumbs = React.useMemo(() => {
            if (Array.isArray(value)) return value;
            if (Array.isArray(defaultValue)) return defaultValue;
            // Neither prop is set — Radix's internal default is a single-thumb
            // slider, so render one thumb.
            return [min] as number[];
        }, [value, defaultValue, min]);

        // Shared reset used by both the double-click gesture and its keyboard
        // equivalent: deliver `resetValue` (or `defaultValue`) via onValueChange.
        // Only meaningful for a controlled slider.
        const applyReset = (): void => {
            if (disabled || !onValueChange) return;
            const target = resetValue ?? defaultValue;
            if (target === undefined) return;
            onValueChange(Array.isArray(target) ? [...target] : [target]);
        };

        // Double-click → reset to `resetValue` (or `defaultValue`). Only meaningful
        // for a controlled slider, since the reset is delivered via `onValueChange`.
        const handleDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
            onDoubleClick?.(event);
            // A disabled slider must not mutate its value via the reset gesture.
            if (event.defaultPrevented) return;
            applyReset();
        };

        // Keyboard equivalent for the pointer-only double-click reset (WCAG 2.5.1 /
        // project rule 6): Delete or Backspace resets to the neutral value, so a
        // keyboard user does not have to arrow-step back manually (Radix's Home/End
        // only reach min/max, not the reset value). Mirrors the Lightroom gesture.
        const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
            onKeyDown?.(event);
            if (event.defaultPrevented) return;
            if (event.key === `Delete` || event.key === `Backspace`) {
                event.preventDefault();
                applyReset();
            }
        };

        return (
            <SliderPrimitive.Root
                ref={ref}
                value={value}
                defaultValue={defaultValue}
                min={min}
                max={max}
                disabled={disabled}
                onValueChange={onValueChange}
                onDoubleClick={handleDoubleClick}
                onKeyDown={handleKeyDown}
                className={cn(
                    // The accessible name lives on the Thumb (the role="slider"
                    // element), not here — a role-less <span> can't expose it.
                    // `min-h-11` gives the Root a 44px-tall pointer/touch hit
                    // row (WCAG 2.5.5) without changing the visuals: the track
                    // stays 1.5 tall and vertically centred via `items-center`.
                    // Radix hit-tests the whole Root, so the taller row widens
                    // the grab area for the touch-centric imageEditor sliders.
                    `relative flex min-h-11 w-full cursor-pointer touch-none items-center px-2 select-none`,
                    // Radix exposes the disabled flag via `data-disabled`, not the
                    // `:disabled` pseudo (which only matches form controls), so the
                    // dim + not-allowed affordance must key off the data attribute.
                    `data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50`,
                    className
                )}
                {...props}
            >
                <SliderPrimitive.Track
                    className={`bg-primary/20 relative h-1.5 w-full grow overflow-hidden rounded-full`}
                >
                    <SliderPrimitive.Range className={`bg-primary absolute h-full`} />
                </SliderPrimitive.Track>
                {thumbs.map((_, i) => {
                    const isSingle = thumbs.length === 1;
                    return (
                        <SliderPrimitive.Thumb
                            key={i}
                            // The Thumb IS the role="slider" element, so it must carry
                            // the accessible name itself — Radix reads the Thumb's own
                            // `aria-label` / `aria-labelledby`, never the Root's. For a
                            // single-thumb slider we forward both from the wrapper; for a
                            // range slider each thumb is named from `thumbLabels[i]` (so
                            // callers can pass translated names instead of Radix's
                            // hardcoded English "Minimum"/"Maximum").
                            aria-label={isSingle ? ariaLabel : thumbLabels?.[i]}
                            aria-labelledby={isSingle ? ariaLabelledBy : undefined}
                            // Radix sets `aria-valuenow` (the numeric index) on the
                            // thumb but no human-readable `aria-valuetext`. Forward
                            // ours so a screen reader announces the mapped label
                            // (e.g. "INFO") instead of a bare "2". Single-thumb only
                            // — a range slider's thumbs need distinct texts and must
                            // supply them per-thumb.
                            aria-valuetext={isSingle ? ariaValueText : undefined}
                            className={`border-primary/50 bg-background focus-visible:ring-ring block h-4 w-4 cursor-pointer rounded-full border-2 shadow transition-colors focus-visible:ring-1 focus-visible:outline-none data-[disabled]:pointer-events-none`}
                        />
                    );
                })}
            </SliderPrimitive.Root>
        );
    }
);
Slider.displayName = SliderPrimitive.Root.displayName;

export type { SliderProps };
export { Slider };
