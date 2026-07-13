import { cn } from "@/lib/utils";
import * as React from "react";

/** Imperative handle exposed by `<MachineMonitor ref={...}>`. */
export interface MachineMonitorHandle {
    connect: () => void;
    disconnect: () => void;
    sendCtrlAltDel: () => void;
    focus: () => void;
    blur: () => void;
    machineShutdown: () => void;
    machineReboot: () => void;
    machineReset: () => void;
    clipboardPaste: (text: string) => void;
    readonly connected: boolean;
}

export interface MachineMonitorProps {
    readonly className?: string;
    readonly style?: React.CSSProperties;
    /** Full WebSocket URL of the VNC stream (ws:// or wss://). */
    readonly url?: string;
    /** Pre-constructed WebSocket — used instead of `url` if provided. */
    readonly websocket?: WebSocket;
    /** Disable keyboard / mouse input to the remote machine. Default: false. */
    readonly viewOnly?: boolean;
    /**
     * Passive read-only mode for embeds / thumbnails / list previews.
     *
     * In addition to `viewOnly`, this prevents the monitor from interacting
     * with the surrounding page at all: the canvas never auto-focuses on
     * mouse enter (react-vnc's default), scroll-wheel events bubble up so
     * the page can scroll, the noVNC keyboard handler does not receive
     * focus, and the dot-cursor never replaces the page cursor. Effectively
     * the monitor becomes a passive picture of the remote screen.
     *
     * Implies `viewOnly`. Default: false.
     */
    readonly readOnly?: boolean;
    /** Scale the framebuffer to fit the container. Default: true. */
    readonly scaleViewport?: boolean;
    /** Renegotiate the remote desktop size when the container resizes. */
    readonly resizeSession?: boolean;
    /** Connect immediately on mount. Default: true. */
    readonly autoConnect?: boolean;
    /** Reconnect interval after a drop in ms. Default: 3000. */
    readonly retryDuration?: number;
    /** Optional VNC password / credentials. */
    readonly password?: string;
    /** Render placeholder while the chunk loads or the connection comes up. */
    readonly loadingLabel?: string;
    /**
     * Accessible / status labels. All optional — English defaults are used
     * for any field left unset. `screen` names the remote-screen region for
     * assistive technology; `connecting` / `connected` / `disconnected` /
     * `securityFailure` are announced through a visually-hidden
     * `role="status"` live region as the connection state changes and are
     * shown in the on-canvas overlay for the disconnected / failed states.
     */
    readonly labels?: MachineMonitorLabels;
    readonly onConnect?: () => void;
    readonly onDisconnect?: () => void;
    readonly onSecurityFailure?: (reason?: string) => void;
}

export interface MachineMonitorLabels {
    readonly screen?: string;
    readonly connecting?: string;
    readonly connected?: string;
    readonly disconnected?: string;
    readonly securityFailure?: string;
}

/** English fallbacks for every {@link MachineMonitorLabels} field. */
export const DEFAULT_MACHINE_MONITOR_LABELS: Required<MachineMonitorLabels> = {
    screen: `Remote machine screen`,
    connecting: `Connecting…`,
    connected: `Connected`,
    disconnected: `Disconnected — reconnecting…`,
    securityFailure: `Connection failed`
};

/** Default placeholder shown by the Suspense fallback when no label is given. */
export const DEFAULT_MACHINE_MONITOR_LOADING_LABEL = `Connecting to remote machine…`;

// react-vnc + @novnc/novnc total ~250 KB. Same lazy-load pattern as Terminal
// (xterm) and CodeViewer (Monaco): consumers that import `MachineMonitor`
// from the library do not pay the cost in their initial JS bundle — the
// chunk is fetched only when a `<MachineMonitor>` first mounts.
const LazyVncMonitor = React.lazy(() => import(`./VncMonitor`));

// react-vnc captures the `websocket` prop by reference on first mount, so the
// only way to switch to a different socket is to remount the inner monitor.
// We therefore need a *stable, per-instance* identity for each WebSocket to
// key on — object identity can't go into a React key string directly, and a
// constant string would never change between two different sockets (the bug
// this guards against). A module-level counter + WeakMap assigns each distinct
// WebSocket a monotonically increasing id the first time we see it; the same
// socket always resolves to the same id, two different sockets never collide,
// and the WeakMap lets the garbage collector reclaim ids for dropped sockets.
let websocketIdCounter = 0;
const websocketIds = new WeakMap<WebSocket, number>();
const getWebsocketId = (socket: WebSocket): number => {
    let id = websocketIds.get(socket);
    if (id === undefined) {
        id = ++websocketIdCounter;
        websocketIds.set(socket, id);
    }
    return id;
};

const Fallback = ({
    className,
    style,
    label
}: {
    className?: string;
    style?: React.CSSProperties;
    label?: string;
}) => (
    <div
        className={cn(
            // Skeleton treatment consistent with the Terminal fallback: a
            // muted surface that pulses (motion-safe so reduced-motion users
            // get a static box) instead of a blank bordered card.
            `MachineMonitor bg-muted/40 text-muted-foreground flex h-full w-full items-center justify-center overflow-hidden rounded-md border text-xs motion-safe:animate-pulse`,
            className
        )}
        style={style}
        role={`status`}
        aria-busy={`true`}
    >
        {label ?? DEFAULT_MACHINE_MONITOR_LOADING_LABEL}
    </div>
);

const MachineMonitor = React.forwardRef<MachineMonitorHandle, MachineMonitorProps>(
    (props, ref) => (
        <React.Suspense
            fallback={
                <Fallback
                    className={props.className}
                    style={props.style}
                    label={props.loadingLabel}
                />
            }
        >
            {/*
             * react-vnc captures `url`, `websocket`, and `autoConnect` in
             * refs the first time the VncScreen mounts, with an empty effect
             * dep array — so changing any of these props later is a no-op.
             * We remount the inner monitor by keying it on the connection
             * identity (url or the WebSocket reference), which forces a
             * fresh connect cycle whenever the consumer changes targets.
             * For the websocket branch we key on a per-socket id (not a
             * constant) so swapping WebSocket A for WebSocket B actually
             * remounts and reconnects instead of silently reusing the dead one.
             */}
            <LazyVncMonitor
                {...props}
                key={
                    props.websocket
                        ? `ws-${getWebsocketId(props.websocket)}`
                        : (props.url ?? `__idle__`)
                }
                ref={ref}
            />
        </React.Suspense>
    )
);

MachineMonitor.displayName = `MachineMonitor`;

export default MachineMonitor;
export { MachineMonitor };
