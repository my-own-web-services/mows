import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MowsContext } from "@/lib/mowsContext/MowsContext";
import {
    resolveCurrentImperativeRequest,
    type ImperativeRequest
} from "./imperativeRequests";

interface ImperativeModalSlotProps {
    readonly request: ImperativeRequest;
}

type AlertSeverity = NonNullable<Extract<ImperativeRequest, { kind: `alert` }>[`severity`]>;

interface SeverityIconResult {
    readonly icon: React.ReactElement;
    readonly srLabel: string;
}

const severityIcon = (
    severity: AlertSeverity,
    t: { severityInfo: string; severityWarning: string; severityError: string; severitySuccess: string }
): SeverityIconResult => {
    switch (severity) {
        case `warning`:
            return {
                icon: <AlertTriangle className={`text-amber-500 shrink-0`} aria-hidden />,
                srLabel: t.severityWarning
            };
        case `error`:
            return {
                icon: <XCircle className={`text-destructive shrink-0`} aria-hidden />,
                srLabel: t.severityError
            };
        case `success`:
            return {
                icon: <CheckCircle2 className={`text-emerald-500 shrink-0`} aria-hidden />,
                srLabel: t.severitySuccess
            };
        default:
            return {
                icon: <Info className={`text-muted-foreground shrink-0`} aria-hidden />,
                srLabel: t.severityInfo
            };
    }
};

/** Renders whichever imperative request is currently active. The slot lives
 *  inside <ModalHandler/> and is keyed externally so each new request resets
 *  the internal prompt/validation state. */
const ImperativeModalSlot = ({ request }: ImperativeModalSlotProps) => {
    const ctx = useContext(MowsContext);
    const t = ctx?.t.modalHandler.imperative;
    const confirmLabel =
        (request.kind !== `alert` && request.confirmLabel) || t?.confirmDefault || `Confirm`;
    const cancelLabel =
        (request.kind !== `alert` && request.cancelLabel) || t?.cancelDefault || `Cancel`;
    const dismissLabel =
        (request.kind === `alert` && request.dismissLabel) || t?.dismissDefault || `OK`;

    const isErrorAlert = request.kind === `alert` && request.severity === `error`;
    const severityLabels = {
        severityInfo: t?.severityInfo ?? `Info:`,
        severityWarning: t?.severityWarning ?? `Warning:`,
        severityError: t?.severityError ?? `Error:`,
        severitySuccess: t?.severitySuccess ?? `Success:`
    };

    const [promptValue, setPromptValue] = useState<string>(
        request.kind === `prompt` ? request.initial ?? `` : ``
    );
    const validationError = useMemo<string | null>(() => {
        if (request.kind !== `prompt`) return null;
        if (!request.validate) return null;
        return request.validate(promptValue);
    }, [request, promptValue]);

    const inputRef = useRef<HTMLInputElement | null>(null);
    useEffect(() => {
        if (request.kind === `prompt`) {
            inputRef.current?.focus();
            inputRef.current?.select();
        }
    }, [request]);

    const onCancel = () => {
        if (request.kind === `confirm`) resolveCurrentImperativeRequest(false);
        else if (request.kind === `prompt`) resolveCurrentImperativeRequest(null);
        else resolveCurrentImperativeRequest(undefined);
    };

    const onConfirm = () => {
        if (request.kind === `confirm`) resolveCurrentImperativeRequest(true);
        else if (request.kind === `prompt`) {
            if (validationError !== null) return;
            resolveCurrentImperativeRequest(promptValue);
        } else resolveCurrentImperativeRequest(undefined);
    };

    // Build extra props conditionally to avoid passing `undefined` values that
    // could clobber Radix's own attribute assignments (e.g. role="dialog").
    // For error alerts we override role to "alertdialog" so screen readers
    // announce them urgently. For descriptions-less dialogs we suppress
    // Radix's aria-describedby auto-wiring so there is no empty SR target.
    const extraContentProps: Record<string, unknown> = {};
    if (isErrorAlert) extraContentProps[`role`] = `alertdialog`;
    if (!request.description) extraContentProps[`aria-describedby`] = undefined;

    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) onCancel();
            }}
        >
            <DialogContent {...extraContentProps}>
                <DialogHeader>
                    <DialogTitle>
                        {request.kind === `alert` ? (() => {
                            const { icon, srLabel } = severityIcon(request.severity ?? `info`, severityLabels);
                            return (
                                <span className={`flex items-center gap-2`}>
                                    {icon}
                                    {/* sr-only prefix gives screen-reader users the severity
                                        without relying on icon colour alone. */}
                                    <span className={`sr-only`}>{srLabel}</span>
                                    {request.title}
                                </span>
                            );
                        })() : (
                            request.title
                        )}
                    </DialogTitle>
                    {request.description && (
                        <DialogDescription className={`whitespace-pre-line`}>
                            {request.description}
                        </DialogDescription>
                    )}
                </DialogHeader>

                {request.kind === `prompt` && (
                    <div className={`flex flex-col gap-1.5`}>
                        <Input
                            ref={inputRef}
                            value={promptValue}
                            placeholder={request.placeholder}
                            onChange={(e) => setPromptValue(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === `Enter`) {
                                    e.preventDefault();
                                    onConfirm();
                                }
                            }}
                            aria-invalid={validationError !== null || undefined}
                        />
                        {validationError !== null && (
                            <p className={`text-destructive text-sm`} role={`alert`}>
                                {validationError || t?.validationFallback || `Invalid value`}
                            </p>
                        )}
                    </div>
                )}

                <DialogFooter>
                    {request.kind !== `alert` && (
                        <Button variant={`ghost`} onClick={onCancel}>
                            {cancelLabel}
                        </Button>
                    )}
                    <Button
                        variant={
                            request.kind === `confirm` && request.danger
                                ? `destructive`
                                : `default`
                        }
                        disabled={request.kind === `prompt` && validationError !== null}
                        onClick={onConfirm}
                    >
                        {request.kind === `alert` ? dismissLabel : confirmLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default ImperativeModalSlot;
