import { Check } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

type StepsOrientation = `horizontal` | `vertical`;
type StepStatus = `completed` | `current` | `upcoming`;
type StepsMode = `progress` | `selection`;
type StepsEndAlignment = `side` | `center`;

interface StepsContextValue {
    orientation: StepsOrientation;
    current: number;
    mode: StepsMode;
    endAlignment: StepsEndAlignment;
}

const StepsContext = React.createContext<StepsContextValue | null>(null);

const useStepsContext = (): StepsContextValue => {
    const mowsContext = React.useContext(StepsContext);
    if (!mowsContext) {
        throw new Error(`<Step> must be rendered inside <Steps>`);
    }
    return mowsContext;
};

interface StepsProps extends React.HTMLAttributes<HTMLOListElement> {
    orientation?: StepsOrientation;
    current: number;
    /**
     * `"progress"` (default) — earlier steps render completed (check icon,
     * primary fill, primary connector), the current step is highlighted, and
     * later steps are muted. Use for wizards that move forward through work.
     *
     * `"selection"` — no notion of completion: every step shows its number,
     * the active (`index === current`) circle is filled with the primary
     * color, all others are neutral. Connectors stay muted. Use when the
     * stepper is just a step picker.
     */
    mode?: StepsMode;
    /**
     * Horizontal-only. Controls how the first and last steps anchor along
     * the row.
     *
     * `"side"` (default) — first step's indicator and label hug the left
     * edge of the row, last step's hug the right edge, middle steps stay
     * centered. The first / last `<li>` get half the flex weight of the
     * middle items so all indicators remain evenly spaced along the row.
     *
     * `"center"` — every step (including first and last) is centered
     * within its equal-width column, so labels never overhang the row
     * edges. Indicators are also evenly spaced.
     *
     * Ignored when `orientation="vertical"`.
     */
    endAlignment?: StepsEndAlignment;
}

/**
 * Stepper indicator that shows progress through a sequence of steps.
 *
 * Children must be `<Step>` elements. Status is derived from `current`:
 * indices `< current` render as completed, `=== current` as current,
 * `> current` as upcoming. Override per-step via `<Step status>`.
 *
 * @example Horizontal (default)
 * ```tsx
 * <Steps current={1}>
 *     <Step title="Account" description="Sign up" />
 *     <Step title="Profile" description="Tell us about yourself" />
 *     <Step title="Done" />
 * </Steps>
 * ```
 *
 * @example Vertical
 * ```tsx
 * <Steps orientation="vertical" current={2}>
 *     <Step title="Pick a plan" />
 *     <Step title="Add payment" />
 *     <Step title="Confirm" />
 * </Steps>
 * ```
 *
 * @example Controlled with a wizard
 * ```tsx
 * const [step, setStep] = React.useState(0);
 * return (
 *     <>
 *         <Steps current={step}>
 *             <Step title="One" />
 *             <Step title="Two" />
 *             <Step title="Three" />
 *         </Steps>
 *         <Button onClick={() => setStep((s) => s + 1)}>Next</Button>
 *     </>
 * );
 * ```
 *
 * @example Per-step status override (e.g. error state)
 * ```tsx
 * <Steps current={1}>
 *     <Step title="Upload" />
 *     <Step title="Process" status="current" />
 *     <Step title="Publish" status="upcoming" />
 * </Steps>
 * ```
 */
const Steps = React.forwardRef<HTMLOListElement, StepsProps>(
    (
        {
            orientation = `horizontal`,
            current,
            mode = `progress`,
            endAlignment = `side`,
            className,
            children,
            ...props
        },
        ref
    ) => {
        const childArray = React.Children.toArray(children);
        // Recreating this object every render would force every consumer of
        // the context to re-render even when none of these values changed;
        // memoize it so identity is stable across renders with equal props.
        const contextValue = React.useMemo<StepsContextValue>(
            () => ({ orientation, current, mode, endAlignment }),
            [orientation, current, mode, endAlignment]
        );
        return (
            <StepsContext.Provider value={contextValue}>
                <ol
                    ref={ref}
                    // `aria-orientation` is NOT a valid attribute for the
                    // implicit `list` role (axe flags it via
                    // `aria-allowed-attr`), so orientation is exposed purely
                    // as a `data-orientation` styling hook — never as ARIA.
                    data-orientation={orientation}
                    className={cn(
                        `flex w-full`,
                        orientation === `horizontal` ? `flex-row` : `flex-col`,
                        className
                    )}
                    {...props}
                >
                    {childArray.map((child, index) => {
                        if (!React.isValidElement<StepProps>(child)) return child;
                        // Index/first/last injection only reaches a *direct*
                        // <Step> child. A <Step> nested inside a wrapper
                        // component would receive these props on the wrapper
                        // and silently fall back to index 0 (wrong number,
                        // connectors on both ends). Warn in development so the
                        // direct-children contract fails loudly, not silently.
                        if (child.type !== Step) {
                            if (process.env.NODE_ENV !== `production`) {
                                const childType = child.type as {
                                    displayName?: string;
                                    name?: string;
                                };
                                const childName =
                                    typeof child.type === `string`
                                        ? child.type
                                        : (childType.displayName ??
                                          childType.name ??
                                          `component`);
                                console.warn(
                                    `<Steps> only supports direct <Step> children; ` +
                                        `received <${childName}>. Wrapped steps are ` +
                                        `misnumbered — render <Step> as a direct child.`
                                );
                            }
                            return child;
                        }
                        return React.cloneElement(child, {
                            index,
                            isFirst: index === 0,
                            isLast: index === childArray.length - 1
                        });
                    })}
                </ol>
            </StepsContext.Provider>
        );
    }
);
Steps.displayName = `Steps`;

interface StepProps extends Omit<React.HTMLAttributes<HTMLLIElement>, `title`> {
    title: React.ReactNode;
    description?: React.ReactNode;
    status?: StepStatus;
    /**
     * Renders a loading ring around the step's indicator circle.
     *
     * - `true` → indeterminate spinner (continuous rotation).
     * - `number` → determinate progress ring filled to that percentage
     *   (clamped to `[0, 100]`).
     * - `false` / omitted → no loading affordance.
     *
     * The ring sits *outside* the indicator so the number / check icon
     * stays readable. Apply this on the step that's actively in flight
     * (typically the one matching `current`).
     */
    loading?: boolean | number;
    /**
     * Accessible name announced for the loading indicator's
     * `role="progressbar"` (e.g. a translated "Loading"). Screen readers
     * append the percentage for determinate rings. Defaults to `"Loading"`.
     */
    loadingLabel?: string;
    /** Injected by <Steps>; do not set manually. */
    index?: number;
    /** Injected by <Steps>; do not set manually. */
    isFirst?: boolean;
    /** Injected by <Steps>; do not set manually. */
    isLast?: boolean;
}

const RING_RADIUS = 16;
const RING_VIEWBOX = 36;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const clampProgress = (value: number): number =>
    Math.max(0, Math.min(100, value));

interface LoadingRingProps {
    progress: number | null;
}

const LoadingRing: React.FC<LoadingRingProps> = ({ progress }) => {
    const isDeterminate = progress !== null;
    const value = isDeterminate ? clampProgress(progress) : 0;
    const dashOffset = isDeterminate
        ? RING_CIRCUMFERENCE * (1 - value / 100)
        : RING_CIRCUMFERENCE * 0.7;
    return (
        <svg
            // Pure decoration: the accessible progressbar semantics live on
            // the visible wrapper span (see `indicator`), NOT on this
            // `aria-hidden` SVG — an aria-hidden element and its role are
            // stripped from the accessibility tree, so a `role="progressbar"`
            // here would never be announced.
            aria-hidden
            data-loading={isDeterminate ? `determinate` : `indeterminate`}
            viewBox={`0 0 ${RING_VIEWBOX} ${RING_VIEWBOX}`}
            className={cn(
                `pointer-events-none absolute -inset-1 h-9 w-9 text-primary`,
                isDeterminate ? `-rotate-90` : `animate-spin`
            )}
            fill={`none`}
        >
            <circle
                cx={RING_VIEWBOX / 2}
                cy={RING_VIEWBOX / 2}
                r={RING_RADIUS}
                stroke={`currentColor`}
                strokeOpacity={0.2}
                strokeWidth={2}
            />
            <circle
                cx={RING_VIEWBOX / 2}
                cy={RING_VIEWBOX / 2}
                r={RING_RADIUS}
                stroke={`currentColor`}
                strokeWidth={2}
                strokeLinecap={`round`}
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
                style={
                    isDeterminate
                        ? { transition: `stroke-dashoffset 250ms ease-out` }
                        : undefined
                }
            />
        </svg>
    );
};

/**
 * One step in a `<Steps>` indicator. Reads orientation and `current` from
 * the parent. The numeric badge is replaced with a check icon once the step
 * is `completed`.
 *
 * @example
 * ```tsx
 * <Step title="Configure" description="Choose your defaults" />
 * ```
 *
 * @example Force a status (overrides the parent's `current`)
 * ```tsx
 * <Step title="Review" status="completed" />
 * ```
 */
const Step = React.forwardRef<HTMLLIElement, StepProps>(
    (
        {
            title,
            description,
            status,
            loading = false,
            loadingLabel = `Loading`,
            index = 0,
            isFirst = false,
            isLast = false,
            className,
            ...props
        },
        ref
    ) => {
        const { orientation, current, mode, endAlignment } = useStepsContext();
        const resolvedStatus: StepStatus =
            status ??
            (mode === `selection`
                ? index === current
                    ? `current`
                    : `upcoming`
                : index < current
                  ? `completed`
                  : index === current
                    ? `current`
                    : `upcoming`);
        const isHorizontal = orientation === `horizontal`;
        const isSelection = mode === `selection`;
        const isLoading = loading !== false;
        const loadingProgress =
            typeof loading === `number` ? clampProgress(loading) : null;
        // A step with an `onClick` is a real control (the documented
        // `selection`-mode pattern). Render its content inside a native
        // `<button>` so it is keyboard-operable (Enter / Space), focusable, and
        // shows a focus-visible ring — instead of a mouse-only, unfocusable
        // `<li onClick>`. The click bubbles from the button to the `<li>` where
        // the caller's `onClick` still lives, so no handler wiring changes.
        const interactive = props.onClick != null;
        const interactiveClasses = `cursor-pointer rounded-md bg-transparent p-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`;

        const indicatorCircle = (
            <span
                aria-hidden
                data-status={resolvedStatus}
                className={cn(
                    `flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-medium transition-colors`,
                    isSelection
                        ? resolvedStatus === `current`
                            ? `border-primary bg-primary text-primary-foreground`
                            : `border-border bg-background text-muted-foreground`
                        : resolvedStatus === `completed`
                          ? `border-primary bg-primary text-primary-foreground`
                          : resolvedStatus === `current`
                            ? `border-primary bg-background text-primary`
                            : `border-border bg-background text-muted-foreground`
                )}
            >
                {!isSelection && resolvedStatus === `completed` ? (
                    <Check className={`h-4 w-4`} />
                ) : (
                    index + 1
                )}
            </span>
        );

        const indicator = isLoading ? (
            <span
                data-loading={
                    loadingProgress !== null ? `determinate` : `indeterminate`
                }
                // Progressbar semantics live on this *visible* wrapper (not
                // the aria-hidden ring) so screen readers announce that the
                // step is in flight — and, for determinate rings, how far.
                role={`progressbar`}
                aria-label={loadingLabel}
                aria-valuenow={
                    loadingProgress !== null ? Math.round(loadingProgress) : undefined
                }
                aria-valuemin={loadingProgress !== null ? 0 : undefined}
                aria-valuemax={loadingProgress !== null ? 100 : undefined}
                className={`relative flex shrink-0 items-center justify-center`}
            >
                {indicatorCircle}
                <LoadingRing progress={loadingProgress} />
            </span>
        ) : (
            indicatorCircle
        );

        const titleNode = (
            <span
                data-status={resolvedStatus}
                className={cn(
                    // `break-words` + `min-w-0` (on the flex ancestors) keeps a
                    // long unbreakable title from inflating its flex column and
                    // wrecking the evenly-spaced indicator layout / row width.
                    `text-sm font-medium break-words`,
                    resolvedStatus === `upcoming`
                        ? `text-muted-foreground`
                        : `text-foreground`
                )}
            >
                {title}
            </span>
        );

        const descriptionNode = description ? (
            <span className={`text-xs text-muted-foreground break-words`}>
                {description}
            </span>
        ) : null;

        if (isHorizontal) {
            const isSingle = isFirst && isLast;
            const isSided = endAlignment === `side` && !isSingle;
            const beforeConnectorPrimary =
                !isSelection &&
                (resolvedStatus === `completed` || resolvedStatus === `current`);
            const afterConnectorPrimary =
                !isSelection && resolvedStatus === `completed`;
            // In "side" mode, the first and last steps render the indicator
            // hard against the row edge — so they only occupy half the
            // horizontal real estate that a middle step does. Splitting the
            // flex weight (0.5 vs 1) keeps the indicators evenly spaced
            // across the full row regardless of how many steps there are.
            const flexWeight = isSingle
                ? `flex-none`
                : isSided && (isFirst || isLast)
                  ? `flex-[0.5]`
                  : `flex-1`;
            const indicatorJustify = isSided
                ? isFirst
                    ? `justify-start`
                    : isLast
                      ? `justify-end`
                      : `justify-center`
                : `justify-center`;
            const labelAlign = isSided
                ? isFirst
                    ? `items-start text-left`
                    : isLast
                      ? `items-end text-right`
                      : `items-center text-center`
                : `items-center text-center`;
            const horizontalContent = (
                <>
                    <div className={cn(`flex w-full items-center`, indicatorJustify)}>
                        {!isFirst ? (
                            <span
                                aria-hidden
                                data-status={resolvedStatus}
                                data-connector={`before`}
                                className={cn(
                                    `mr-2 h-px flex-1`,
                                    beforeConnectorPrimary ? `bg-primary` : `bg-border`
                                )}
                            />
                        ) : !isSided && !isSingle ? (
                            // Invisible spacer in "center" mode keeps the first
                            // indicator centered within its equal-width column.
                            <span aria-hidden className={`mr-2 h-px flex-1`} />
                        ) : null}
                        {indicator}
                        {!isLast ? (
                            <span
                                aria-hidden
                                data-status={resolvedStatus}
                                data-connector={`after`}
                                className={cn(
                                    `ml-2 h-px flex-1`,
                                    afterConnectorPrimary ? `bg-primary` : `bg-border`
                                )}
                            />
                        ) : !isSided && !isSingle ? (
                            <span aria-hidden className={`ml-2 h-px flex-1`} />
                        ) : null}
                    </div>
                    <div className={cn(`mt-2 flex min-w-0 flex-col`, labelAlign)}>
                        {titleNode}
                        {descriptionNode}
                    </div>
                </>
            );
            return (
                <li
                    ref={ref}
                    data-status={resolvedStatus}
                    data-end-alignment={endAlignment}
                    aria-current={resolvedStatus === `current` ? `step` : undefined}
                    className={cn(`flex min-w-0 flex-col`, flexWeight, className)}
                    {...props}
                >
                    {interactive ? (
                        <button
                            type={`button`}
                            className={cn(`flex w-full flex-col`, interactiveClasses)}
                        >
                            {horizontalContent}
                        </button>
                    ) : (
                        horizontalContent
                    )}
                </li>
            );
        }

        const verticalContent = (
            <>
                <div className={`flex flex-col items-center`}>
                    {indicator}
                    {!isLast && (
                        <span
                            aria-hidden
                            data-status={resolvedStatus}
                            className={cn(
                                `my-1 w-px flex-1`,
                                !isSelection && resolvedStatus === `completed`
                                    ? `bg-primary`
                                    : `bg-border`
                            )}
                        />
                    )}
                </div>
                <div className={cn(`flex min-w-0 flex-col`, !isLast && `pb-4`)}>
                    {titleNode}
                    {descriptionNode}
                </div>
            </>
        );
        return (
            <li
                ref={ref}
                data-status={resolvedStatus}
                aria-current={resolvedStatus === `current` ? `step` : undefined}
                className={cn(`flex gap-3`, className)}
                {...props}
            >
                {interactive ? (
                    <button
                        type={`button`}
                        className={cn(`flex w-full gap-3`, interactiveClasses)}
                    >
                        {verticalContent}
                    </button>
                ) : (
                    verticalContent
                )}
            </li>
        );
    }
);
Step.displayName = `Step`;

export {
    Step,
    Steps,
    type StepProps,
    type StepsEndAlignment,
    type StepsMode,
    type StepsOrientation,
    type StepsProps,
    type StepStatus
};
