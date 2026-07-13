import { cn } from "@/lib/utils";
import * as React from "react";
import { VncScreen, type VncScreenHandle } from "react-vnc";
import {
    DEFAULT_MACHINE_MONITOR_LABELS,
    type MachineMonitorHandle,
    type MachineMonitorProps
} from "./MachineMonitor";

type ConnectionState = `connecting` | `connected` | `disconnected` | `failed`;

const VncMonitor = React.forwardRef<MachineMonitorHandle, MachineMonitorProps>(
    (
        {
            className,
            style,
            url,
            websocket,
            viewOnly,
            readOnly = false,
            scaleViewport = true,
            resizeSession,
            autoConnect = true,
            retryDuration = 3000,
            password,
            labels,
            onConnect,
            onDisconnect,
            onSecurityFailure
        },
        forwardedRef
    ) => {
        const screenRef = React.useRef<VncScreenHandle>(null);

        // Track the live connection state so we can (a) announce transitions
        // through a visually-hidden role="status" live region and (b) paint a
        // visible text overlay for the disconnected / failed states instead of
        // leaving the user staring at a silent frozen rectangle.
        const [connectionState, setConnectionState] =
            React.useState<ConnectionState>(autoConnect ? `connecting` : `disconnected`);
        const [failureReason, setFailureReason] = React.useState<string | undefined>(
            undefined
        );

        const handleConnect = React.useCallback(() => {
            setConnectionState(`connected`);
            setFailureReason(undefined);
            onConnect?.();
        }, [onConnect]);

        const handleDisconnect = React.useCallback(() => {
            // A security failure already put us in the `failed` state; a
            // trailing disconnect must not overwrite that more specific status.
            setConnectionState((prev) => (prev === `failed` ? prev : `disconnected`));
            onDisconnect?.();
        }, [onDisconnect]);

        const handleSecurityFailure = React.useCallback(
            (reason?: string) => {
                setConnectionState(`failed`);
                setFailureReason(reason);
                onSecurityFailure?.(reason);
            },
            [onSecurityFailure]
        );

        const l = {
            screen: labels?.screen ?? DEFAULT_MACHINE_MONITOR_LABELS.screen,
            connecting: labels?.connecting ?? DEFAULT_MACHINE_MONITOR_LABELS.connecting,
            connected: labels?.connected ?? DEFAULT_MACHINE_MONITOR_LABELS.connected,
            disconnected:
                labels?.disconnected ?? DEFAULT_MACHINE_MONITOR_LABELS.disconnected,
            securityFailure:
                labels?.securityFailure ??
                DEFAULT_MACHINE_MONITOR_LABELS.securityFailure
        };

        const statusText =
            connectionState === `connected`
                ? l.connected
                : connectionState === `connecting`
                  ? l.connecting
                  : connectionState === `failed`
                    ? failureReason
                        ? `${l.securityFailure}: ${failureReason}`
                        : l.securityFailure
                    : l.disconnected;

        // Only the non-live states get a visible on-canvas overlay — while
        // connected the framebuffer itself is the feedback.
        const showOverlay =
            connectionState === `disconnected` || connectionState === `failed`;

        // An interactive monitor captures keyboard input for the remote
        // machine, so it is an ARIA application; a passive preview is a plain
        // labelled region.
        const interactive = !readOnly && !viewOnly;

        React.useImperativeHandle(
            forwardedRef,
            (): MachineMonitorHandle => ({
                connect: () => screenRef.current?.connect(),
                disconnect: () => screenRef.current?.disconnect(),
                sendCtrlAltDel: () => screenRef.current?.sendCtrlAltDel(),
                focus: () => screenRef.current?.focus(),
                blur: () => screenRef.current?.blur(),
                machineShutdown: () => screenRef.current?.machineShutdown(),
                machineReboot: () => screenRef.current?.machineReboot(),
                machineReset: () => screenRef.current?.machineReset(),
                clipboardPaste: (text) =>
                    screenRef.current?.clipboardPaste(text),
                get connected() {
                    return screenRef.current?.connected ?? false;
                }
            }),
            []
        );

        const rfbOptions = React.useMemo(
            () => (password ? { credentials: { password } } : undefined),
            [password]
        );

        return (
            <div
                style={style}
                role={interactive ? `application` : `region`}
                aria-label={l.screen}
                className={cn(
                    `MachineMonitor bg-card relative flex h-full w-full items-center justify-center overflow-hidden rounded-md border`,
                    className
                )}
            >
                {/*
                 * Visually-hidden polite live region: assistive technology
                 * hears connect / disconnect / security-failure transitions
                 * that are otherwise invisible on a canvas-only surface.
                 */}
                <span role={`status`} aria-live={`polite`} className={`sr-only`}>
                    {statusText}
                </span>
                {/*
                 * In `readOnly` mode the inner wrapper is `pointer-events:none`
                 * so the page beneath/around the monitor keeps full control:
                 * react-vnc's own outer div uses onMouseEnter to blur the
                 * surrounding focus and grab the canvas (so noVNC can install
                 * its keyboard handler); with pointer-events disabled that
                 * handler never fires. Scroll wheel and click events also pass
                 * through. `select-none` keeps the canvas from stealing text
                 * selection on the surrounding page.
                 */}
                <div
                    className={cn(
                        `h-full w-full`,
                        readOnly && `pointer-events-none select-none`
                    )}
                >
                    <VncScreen
                        ref={screenRef}
                        url={url}
                        websocket={websocket}
                        viewOnly={readOnly ? true : viewOnly}
                        focusOnClick={readOnly ? false : undefined}
                        showDotCursor={readOnly ? false : undefined}
                        scaleViewport={scaleViewport}
                        resizeSession={resizeSession}
                        autoConnect={autoConnect}
                        retryDuration={retryDuration}
                        rfbOptions={rfbOptions}
                        background={`transparent`}
                        onConnect={handleConnect}
                        onDisconnect={handleDisconnect}
                        onSecurityFailure={handleSecurityFailure}
                        className={`h-full w-full`}
                    />
                </div>
                {/*
                 * Visible text state for the disconnected / failed cases so a
                 * sighted user is not left with a silent frozen rectangle. It
                 * is aria-hidden because the sr-only status region above already
                 * announces the same text, and pointer-events-none so it never
                 * blocks the retrying canvas beneath it.
                 */}
                {showOverlay && (
                    <div
                        aria-hidden
                        className={cn(
                            `pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center text-xs`,
                            connectionState === `failed`
                                ? `bg-card/80 text-destructive`
                                : `bg-card/70 text-muted-foreground`
                        )}
                    >
                        <span
                            className={cn(
                                connectionState === `disconnected` &&
                                    `motion-safe:animate-pulse`
                            )}
                        >
                            {statusText}
                        </span>
                    </div>
                )}
            </div>
        );
    }
);

VncMonitor.displayName = `VncMonitor`;

export default VncMonitor;
