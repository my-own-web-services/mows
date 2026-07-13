import { Button } from "@/components/ui/button";
import { log } from "@/lib/logging";
import { cn } from "@/lib/utils";
import { Check, Copy } from "lucide-react";
import {
    type ButtonHTMLAttributes,
    type CSSProperties,
    forwardRef,
    useEffect,
    useRef,
    useState
} from "react";
import { toast as sonnerToast } from "sonner";

interface CopyValueButtonProps
    extends Omit<
        ButtonHTMLAttributes<HTMLButtonElement>,
        `value` | `title` | `type`
    > {
    readonly className?: string;
    readonly style?: CSSProperties;
    readonly value: string;
    /** Optional visible label. When omitted the button is icon-only. */
    readonly label?: string;
    readonly title?: string;
    /**
     * Accessible name + tooltip fallback. Used as the button's `aria-label`
     * whenever no visible `label` is rendered (the icon-only variant), so the
     * control is never nameless to assistive tech. Defaults to `Copy` — route
     * through the Translation system at the call site for localized apps.
     */
    readonly copyLabel?: string;
    /**
     * Announced (via a visually-hidden live region) and shown in the tooltip
     * after a successful copy. Defaults to `Copied`.
     */
    readonly copiedLabel?: string;
    /**
     * If set, a toast is fired on successful copy. Pass `true` for a default
     * message (the `copiedLabel`), or a string to use as the toast message.
     */
    readonly toastOnCopy?: boolean | string;
}

const CopyValueButton = forwardRef<HTMLButtonElement, CopyValueButtonProps>(
    (
        {
            className,
            style,
            value,
            label,
            title,
            copyLabel = `Copy`,
            copiedLabel = `Copied`,
            toastOnCopy,
            ...props
        },
        ref
    ) => {
        const [copied, setCopied] = useState(false);
        const timeoutRef = useRef<NodeJS.Timeout | null>(null);

        useEffect(() => {
            return () => {
                // Clean up timeout if component unmounts
                if (timeoutRef.current) {
                    clearTimeout(timeoutRef.current);
                }
            };
        }, []);

        const copyClick = async () => {
            try {
                await navigator.clipboard.writeText(value);

                setCopied(true);

                if (toastOnCopy) {
                    const message =
                        typeof toastOnCopy === `string` ? toastOnCopy : copiedLabel;
                    sonnerToast.success(message);
                }

                if (timeoutRef.current) {
                    clearTimeout(timeoutRef.current);
                }

                timeoutRef.current = setTimeout(() => {
                    setCopied(false);
                    timeoutRef.current = null;
                }, 1500);
            } catch (err) {
                log.error(`Failed to copy text: `, err);
            }
        };

        return (
            <Button
                {...props}
                ref={ref}
                type={`button`}
                variant={`ghost`}
                style={style}
                // Icon-only usages have no visible text — give the control an
                // accessible name so screen readers can reach and describe it.
                // When a visible `label` is present it already names the button;
                // we still set aria-label to keep the name stable across the
                // copied-state icon swap.
                aria-label={label ?? copyLabel}
                title={copied ? copiedLabel : (title ?? copyLabel)}
                onClick={copyClick}
                className={cn(
                    // Strip the default Button size box so the control keeps the
                    // compact, content-hugging footprint it had as a bare
                    // element — callers size it via `className`
                    // (e.g. `h-6 w-6`).
                    `CopyValueButton text-muted-foreground h-auto w-auto gap-2 p-0 text-sm font-normal select-none`,
                    className
                )}
            >
                {label !== undefined && <span>{label}</span>}
                {copied ? (
                    <Check
                        className={`text-success h-4 w-4 duration-200`}
                        aria-hidden
                        strokeWidth={2}
                    />
                ) : (
                    <Copy className={`h-4 w-4`} aria-hidden strokeWidth={1.75} />
                )}
                {/* Visually-hidden live region: the icon + colour swap is not
                    perceivable by screen-reader users, so announce the copied
                    state as polite status text. */}
                <span className={`sr-only`} role={`status`} aria-live={`polite`}>
                    {copied ? copiedLabel : ``}
                </span>
            </Button>
        );
    }
);

CopyValueButton.displayName = `CopyValueButton`;

export default CopyValueButton;
