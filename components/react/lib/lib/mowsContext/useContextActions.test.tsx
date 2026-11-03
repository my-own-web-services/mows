import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { MowsProvider, useMows } from "./MowsContext";
import { useContextActions } from "./useContextActions";
import { Action, ActionManager, ActionVisibility } from "./ActionManager";

// Build a trivial contextual action whose label carries `n`, so a test can
// prove the latest closure was used by reading the produced action's label.
const labelAction = (n: number) =>
    new Action({
        id: `row.pin`,
        category: `Row`,
        actionHandlers: new Map([
            [
                `h`,
                {
                    id: `h`,
                    getState: () => ({ visibility: ActionVisibility.Shown, label: `pin-${n}` }),
                    executeAction: () => undefined
                }
            ]
        ])
    });

// Module-scoped result sink so the harness button can publish what
// getContextActions produced (kept out of component state to avoid a re-render
// race with the assertion).
let capturedResult = ``;
const setResult = (v: string) => {
    capturedResult = v;
};

// Contributes a provider via the hook and lets the test resolve/mutate it.
const Contributor = ({ id = `row` }: { id?: string }) => {
    const { actionManager } = useMows();
    const [n, setN] = useState(1);
    useContextActions(id, () => [labelAction(n)]);
    return (
        <div>
            <div data-context-actions={id} data-testid={`row`} />
            <button
                type={`button`}
                onClick={() => {
                    const el = screen.getByTestId(`row`);
                    const actions = actionManager.getContextActions(el);
                    setResult(actions[0]?.getState().label ?? `none`);
                }}
            >
                resolve
            </button>
            <button type={`button`} onClick={() => setN((v) => v + 1)}>
                bump
            </button>
        </div>
    );
};

// Observes the registry on the SAME (stable) manager instance.
const Probe = ({ id = `row` }: { id?: string }) => {
    const { actionManager } = useMows();
    return (
        <span data-testid={`present`}>
            {String(actionManager.hasContextActionProvider(id))}
        </span>
    );
};

// Captures the (stable) ActionManager so the test can query the registry
// directly, without depending on a component re-rendering after cleanup.
let capturedManager: ActionManager | null = null;
const Capture = () => {
    capturedManager = useMows().actionManager;
    return null;
};
// Read the captured manager without the control-flow narrowing that an
// inline `capturedManager?.…` would collapse to `never` after a `= null` reset.
const requireManager = (): ActionManager => {
    if (!capturedManager) throw new Error(`ActionManager not captured`);
    return capturedManager;
};

describe(`useContextActions`, () => {
    const renderHarness = (ui: React.ReactNode) =>
        render(
            <MowsProvider
                storagePrefix={`ctx-hook-test`}
                authAdapter={{ isAuthenticated: true, signIn: vi.fn(), signOut: vi.fn() }}
                dnd={false}
            >
                {ui}
            </MowsProvider>
        );

    it(`registers the provider so getContextActions returns its actions`, async () => {
        capturedResult = ``;
        renderHarness(
            <>
                <Contributor />
                <Probe />
            </>
        );
        expect(screen.getByTestId(`present`)).toHaveTextContent(`true`);
        await userEvent.click(screen.getByText(`resolve`));
        expect(capturedResult).toBe(`pin-1`);
    });

    it(`always uses the latest closure (fresh state), without re-registering`, async () => {
        capturedResult = ``;
        renderHarness(<Contributor />);
        // Change component state that the provider closes over.
        await userEvent.click(screen.getByText(`bump`));
        await userEvent.click(screen.getByText(`resolve`));
        // The provider ran with n=2 even though the registration is stable.
        expect(capturedResult).toBe(`pin-2`);
    });

    it(`unregisters the provider on unmount (manager stays the same)`, async () => {
        capturedManager = null;
        // Toggle the Contributor OUT while keeping the Provider (and its
        // ActionManager) mounted, so the registry is observed on one manager.
        const Root = () => {
            const [show, setShow] = useState(true);
            return (
                <>
                    <Capture />
                    {show && <Contributor />}
                    <button type={`button`} onClick={() => setShow(false)}>
                        drop
                    </button>
                </>
            );
        };
        renderHarness(<Root />);
        expect(requireManager().hasContextActionProvider(`row`)).toBe(true);
        // Unmount the Contributor — its useContextActions cleanup must fire.
        await userEvent.click(screen.getByText(`drop`));
        expect(requireManager().hasContextActionProvider(`row`)).toBe(false);
    });
});
