import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import MachineMonitor from "./MachineMonitor";

// We mock react-vnc — the actual library renders a canvas and opens a real
// WebSocket on mount, neither of which work under jsdom. The stub captures
// every render so we can verify how MachineMonitor forwards props and
// remounts on url change. This keeps our assertions on the real VncMonitor
// wrapper (which is the file under test for the readOnly / remount logic).
const screenRenderMock = vi.fn();
let mountedInstances = 0;
let totalMounts = 0;

vi.mock(`react-vnc`, () => {
    interface StubProps {
        readonly url?: string;
        readonly websocket?: WebSocket;
        readonly viewOnly?: boolean;
        readonly focusOnClick?: boolean;
        readonly showDotCursor?: boolean;
        readonly autoConnect?: boolean;
        readonly onConnect?: () => void;
        readonly onDisconnect?: () => void;
        readonly onSecurityFailure?: (reason?: string) => void;
    }
    const VncScreen = React.forwardRef<unknown, StubProps>((props, _ref) => {
        screenRenderMock(props);
        React.useEffect(() => {
            mountedInstances += 1;
            totalMounts += 1;
            return () => {
                mountedInstances -= 1;
            };
        }, []);
        return (
            <div data-testid={`vnc-screen-stub`}>
                <span data-testid={`stub-url`}>{props.url ?? ``}</span>
                <span data-testid={`stub-viewonly`}>{String(!!props.viewOnly)}</span>
                <span data-testid={`stub-focus-on-click`}>{String(props.focusOnClick)}</span>
                <span data-testid={`stub-dot-cursor`}>{String(props.showDotCursor)}</span>
                {/* Let tests drive the VNC lifecycle callbacks the wrapper wires up. */}
                <button data-testid={`emit-connect`} onClick={() => props.onConnect?.()} />
                <button
                    data-testid={`emit-disconnect`}
                    onClick={() => props.onDisconnect?.()}
                />
                <button
                    data-testid={`emit-security-failure`}
                    onClick={() => props.onSecurityFailure?.(`auth rejected`)}
                />
            </div>
        );
    });
    VncScreen.displayName = `VncScreenStub`;
    return { VncScreen };
});

describe(`MachineMonitor`, () => {
    it(`remounts the inner VncScreen when the url prop changes`, async () => {
        screenRenderMock.mockClear();
        mountedInstances = 0;

        const { rerender } = render(<MachineMonitor url={`ws://a:5900`} />);
        await waitFor(() =>
            expect(screen.getByTestId(`stub-url`)).toHaveTextContent(`ws://a:5900`)
        );
        // Exactly one VncScreen mounted at this point.
        expect(mountedInstances).toBe(1);

        rerender(<MachineMonitor url={`ws://b:5900`} />);
        await waitFor(() =>
            expect(screen.getByTestId(`stub-url`)).toHaveTextContent(`ws://b:5900`)
        );
        // The new VncScreen instance must replace the previous one. If
        // MachineMonitor merely passed the new url as a prop (no remount),
        // react-vnc would silently ignore it because its connect-effect runs
        // once with [] deps — that's the bug this test guards against.
        expect(mountedInstances).toBe(1);
        const calledWithNewUrl = screenRenderMock.mock.calls.some(
            (c) => c[0].url === `ws://b:5900`
        );
        expect(calledWithNewUrl).toBe(true);
    });

    it(`remounts the inner VncScreen when the websocket instance is swapped`, async () => {
        screenRenderMock.mockClear();
        mountedInstances = 0;
        totalMounts = 0;

        // react-vnc captures the socket by reference on first mount, so the
        // only way to switch sockets is a genuine remount. A fake socket
        // object is enough — MachineMonitor only uses it for key identity and
        // forwards it to the (mocked) VncScreen.
        const socketA = {} as unknown as WebSocket;
        const socketB = {} as unknown as WebSocket;

        const { rerender } = render(<MachineMonitor websocket={socketA} />);
        await waitFor(() => expect(screen.getByTestId(`vnc-screen-stub`)).toBeInTheDocument());
        expect(mountedInstances).toBe(1);
        expect(totalMounts).toBe(1);

        // Re-rendering with the *same* socket must NOT remount.
        rerender(<MachineMonitor websocket={socketA} />);
        await waitFor(() => expect(screen.getByTestId(`vnc-screen-stub`)).toBeInTheDocument());
        expect(mountedInstances).toBe(1);
        expect(totalMounts).toBe(1);

        // Swapping to a different socket must remount: old one unmounts, a
        // fresh instance mounts (net still 1, but total climbs to 2). Before
        // the fix the key was the constant `ws-instance`, so this stayed at 1
        // and react-vnc kept using the dead socketA.
        rerender(<MachineMonitor websocket={socketB} />);
        await waitFor(() => expect(totalMounts).toBe(2));
        expect(mountedInstances).toBe(1);
    });

    it(`readOnly forces viewOnly + disables focusOnClick / dot cursor`, async () => {
        render(<MachineMonitor url={`ws://x:5900`} readOnly />);
        await waitFor(() => {
            expect(screen.getByTestId(`stub-viewonly`)).toHaveTextContent(`true`);
            expect(screen.getByTestId(`stub-focus-on-click`)).toHaveTextContent(`false`);
            expect(screen.getByTestId(`stub-dot-cursor`)).toHaveTextContent(`false`);
        });
    });

    it(`readOnly wraps the canvas in a pointer-events:none element`, async () => {
        const { container } = render(<MachineMonitor url={`ws://x:5900`} readOnly />);
        await waitFor(() => expect(screen.getByTestId(`vnc-screen-stub`)).toBeInTheDocument());

        // The stub is wrapped by VncMonitor's inner div, which must carry
        // pointer-events-none + select-none in readOnly mode so the
        // surrounding page keeps full control of mouse / scroll / focus.
        const stub = screen.getByTestId(`vnc-screen-stub`);
        const inner = stub.parentElement!;
        expect(inner.className).toContain(`pointer-events-none`);
        expect(inner.className).toContain(`select-none`);

        // Also: the outer MachineMonitor container is *not* the one with
        // pointer-events-none — that would defeat tooltips / overlays from
        // the consumer that sit on top of the monitor frame.
        const outer = container.querySelector(`.MachineMonitor`);
        expect(outer?.className ?? ``).not.toContain(`pointer-events-none`);
    });

    it(`does not set pointer-events:none when readOnly is omitted`, async () => {
        render(<MachineMonitor url={`ws://x:5900`} />);
        await waitFor(() => expect(screen.getByTestId(`vnc-screen-stub`)).toBeInTheDocument());

        const stub = screen.getByTestId(`vnc-screen-stub`);
        const inner = stub.parentElement!;
        expect(inner.className).not.toContain(`pointer-events-none`);

        // viewOnly defaults to falsy when neither viewOnly nor readOnly is set.
        expect(screen.getByTestId(`stub-viewonly`)).toHaveTextContent(`false`);
    });

    it(`explicit viewOnly is preserved when readOnly is not set`, async () => {
        render(<MachineMonitor url={`ws://x:5900`} viewOnly />);
        await waitFor(() =>
            expect(screen.getByTestId(`stub-viewonly`)).toHaveTextContent(`true`)
        );
        const stub = screen.getByTestId(`vnc-screen-stub`);
        const inner = stub.parentElement!;
        // viewOnly alone must not trigger the passive page wrapper.
        expect(inner.className).not.toContain(`pointer-events-none`);
    });

    it(`labels the interactive monitor as an application region with a default name`, async () => {
        const { container } = render(<MachineMonitor url={`ws://x:5900`} />);
        await waitFor(() => expect(screen.getByTestId(`vnc-screen-stub`)).toBeInTheDocument());
        const region = container.querySelector(`.MachineMonitor`)!;
        // Interactive (not readOnly / viewOnly) → application role.
        expect(region).toHaveAttribute(`role`, `application`);
        expect(region).toHaveAttribute(`aria-label`, `Remote machine screen`);
    });

    it(`downgrades to a passive region role in readOnly mode`, async () => {
        const { container } = render(<MachineMonitor url={`ws://x:5900`} readOnly />);
        await waitFor(() => expect(screen.getByTestId(`vnc-screen-stub`)).toBeInTheDocument());
        expect(container.querySelector(`.MachineMonitor`)).toHaveAttribute(`role`, `region`);
    });

    it(`announces connection state through a role="status" live region`, async () => {
        const user = userEvent.setup();
        render(<MachineMonitor url={`ws://x:5900`} />);
        await waitFor(() => expect(screen.getByTestId(`vnc-screen-stub`)).toBeInTheDocument());

        // autoConnect defaults to true → starts in the connecting state.
        const status = screen.getByRole(`status`);
        expect(status).toHaveTextContent(`Connecting…`);

        await user.click(screen.getByTestId(`emit-connect`));
        expect(screen.getByRole(`status`)).toHaveTextContent(`Connected`);

        await user.click(screen.getByTestId(`emit-disconnect`));
        expect(screen.getByRole(`status`)).toHaveTextContent(`Disconnected — reconnecting…`);
    });

    it(`paints a visible overlay with the failure reason on a security failure`, async () => {
        const user = userEvent.setup();
        const onSecurityFailure = vi.fn();
        render(<MachineMonitor url={`ws://x:5900`} onSecurityFailure={onSecurityFailure} />);
        await waitFor(() => expect(screen.getByTestId(`vnc-screen-stub`)).toBeInTheDocument());

        await user.click(screen.getByTestId(`emit-security-failure`));
        // The consumer callback still fires…
        expect(onSecurityFailure).toHaveBeenCalledWith(`auth rejected`);
        // …and the failure surfaces both to AT (status) and on-canvas.
        expect(screen.getByRole(`status`)).toHaveTextContent(
            `Connection failed: auth rejected`
        );
    });

    it(`lets accessible labels be overridden via the labels prop`, async () => {
        const { container } = render(
            <MachineMonitor url={`ws://x:5900`} labels={{ screen: `Node console` }} />
        );
        await waitFor(() => expect(screen.getByTestId(`vnc-screen-stub`)).toBeInTheDocument());
        expect(container.querySelector(`.MachineMonitor`)).toHaveAttribute(
            `aria-label`,
            `Node console`
        );
    });
});
