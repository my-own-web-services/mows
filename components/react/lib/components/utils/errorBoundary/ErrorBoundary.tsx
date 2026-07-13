import { log } from "@/lib/logging";
import { MowsContext } from "@/lib/mowsContext/MowsContext";
import { cn } from "@/lib/utils";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { toast as sonnerToast } from "sonner";
import { Button } from "../../ui/button";

export interface ErrorBoundaryProps {
    readonly children: ReactNode;
    /**
     * Custom UI to render in place of the subtree once an error has been
     * caught. When omitted, a minimal accessible default ("Something went
     * wrong" + a "Try again" button) is rendered instead.
     */
    readonly fallback?: ReactNode;
    /**
     * Invoked after an error is caught (alongside the automatic toast). Use
     * this to forward the error to your own telemetry/reporting pipeline.
     */
    readonly onError?: (error: Error, info: ErrorInfo) => void;
    readonly className?: string;
}

interface ErrorBoundaryState {
    readonly error: Error | null;
}

/**
 * `ErrorBoundary` catches render-time errors thrown anywhere in its child
 * subtree, surfaces the error message in a toast (via the same `sonner`
 * channel the rest of the library uses, so theming/positioning stay
 * consistent), and renders a fallback UI instead of letting the whole React
 * tree unmount.
 *
 * Agents and devs: wrap any risky subtree in `<ErrorBoundary>` as often as
 * appropriate — data-driven panels, third-party widgets, lazily-loaded
 * sections, and route roots are all good candidates. A boundary only catches
 * errors from the components *below* it, so prefer several focused boundaries
 * over a single top-level one: that way one failing panel degrades to its
 * fallback without taking down the rest of the page.
 *
 * @example
 * ```tsx
 * <ErrorBoundary fallback={<MyPanelError />}>
 *     <DataDrivenPanel />
 * </ErrorBoundary>
 * ```
 */
export default class ErrorBoundary extends Component<
    ErrorBoundaryProps,
    ErrorBoundaryState
> {
    static contextType = MowsContext;
    declare context: React.ContextType<typeof MowsContext>;

    constructor(props: ErrorBoundaryProps) {
        super(props);
        this.state = { error: null };
    }

    static getDerivedStateFromError = (error: Error): ErrorBoundaryState => {
        return { error };
    };

    componentDidCatch = (error: Error, info: ErrorInfo): void => {
        log.error(`ErrorBoundary caught an error:`, error, info);
        // Surface the failure to the user through the library's established
        // toast channel so theming/i18n/positioning match every other toast.
        const fallbackMsg =
            this.context?.t.errorBoundary.somethingWentWrong ?? `Something went wrong`;
        sonnerToast.error(error.message || fallbackMsg);
        this.props.onError?.(error, info);
    };

    reset = (): void => {
        this.setState({ error: null });
    };

    render(): ReactNode {
        const { error } = this.state;
        const { children, fallback, className } = this.props;

        if (error !== null) {
            if (fallback !== undefined) {
                return fallback;
            }

            return (
                <div
                    role={`alert`}
                    className={cn(
                        `ErrorBoundary text-muted-foreground flex flex-col items-center justify-center gap-3 rounded-md border border-border bg-card p-6 text-center text-sm`,
                        className
                    )}
                >
                    <p className={`text-foreground font-medium`}>
                        {this.context?.t.errorBoundary.title ?? `Something went wrong`}
                    </p>
                    {error.message ? (
                        <p className={`text-muted-foreground break-words`}>
                            {error.message}
                        </p>
                    ) : null}
                    <Button variant={`outline`} size={`sm`} onClick={this.reset}>
                        {this.context?.t.errorBoundary.tryAgain ?? `Try again`}
                    </Button>
                </div>
            );
        }

        return children;
    }
}
