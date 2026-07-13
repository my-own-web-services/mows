import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import baseEn from "../../../lib/languages/en-US/default";
import { MowsContext, type MowsContextType } from "../../../lib/mowsContext/MowsContext";
import type { DevToolsConfig, DevToolsRunnable } from "../../../lib/mowsContext/devTools";
import DevToolsPanel from "./DevToolsPanel";

/** A promise you can resolve / reject imperatively — lets a test hold a
 * runnable in the `running` state and then complete it deterministically,
 * without real timers. */
interface Deferred {
    readonly promise: Promise<void>;
    readonly resolve: () => void;
    readonly reject: (error: unknown) => void;
}

const defer = (): Deferred => {
    let resolve!: () => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<void>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
};

/** Minimal context — the panel only reads `t` and `devTools`. */
const buildContext = (devTools: DevToolsConfig | null): MowsContextType =>
    ({
        t: baseEn,
        devTools
    }) as unknown as MowsContextType;

const renderPanel = (
    props: React.ComponentProps<typeof DevToolsPanel> = {},
    devTools: DevToolsConfig | null = null
) =>
    render(
        <MowsContext.Provider value={buildContext(devTools)}>
            <DevToolsPanel {...props} />
        </MowsContext.Provider>
    );

const rowFor = (name: string): HTMLElement => {
    const label = screen.getByText(name);
    const row = label.closest(`li`);
    if (!row) throw new Error(`no row found for runnable "${name}"`);
    return row;
};

describe(`DevToolsPanel`, () => {
    it(`renders the tasks, api-tests and logging sections`, () => {
        renderPanel();
        expect(
            screen.getByRole(`heading`, { name: baseEn.devPanel.tasks.title })
        ).toBeInTheDocument();
        expect(
            screen.getByRole(`heading`, { name: baseEn.devPanel.apiTests.title })
        ).toBeInTheDocument();
        // LoggingConfig mounts its own card title.
        expect(screen.getByText(baseEn.loggingConfig.title)).toBeInTheDocument();
    });

    it(`renders the empty state when nothing is registered`, () => {
        renderPanel();
        expect(screen.getByText(baseEn.devPanel.tasks.emptyTitle)).toBeInTheDocument();
        expect(screen.getByText(baseEn.devPanel.apiTests.emptyTitle)).toBeInTheDocument();
        // The empty description interpolates the literal `devTools` prop name.
        const emptyDescriptions = screen.getAllByText(/devTools prop on/);
        expect(emptyDescriptions.length).toBeGreaterThanOrEqual(2);
    });

    it(`interpolates the tasks count with the number of visible tasks`, () => {
        const tasks: DevToolsRunnable[] = [
            { id: `a`, name: `Alpha`, run: vi.fn() },
            { id: `b`, name: `Beta`, run: vi.fn() }
        ];
        renderPanel({ tasks });
        expect(screen.getByTestId(`devtools-tasks-count`)).toHaveTextContent(`2 tasks`);
    });

    it(`filters tasks by the search box and shows the query when nothing matches`, async () => {
        const user = userEvent.setup();
        const tasks: DevToolsRunnable[] = [
            { id: `seed`, name: `Seed database`, run: vi.fn() },
            { id: `clear`, name: `Clear cache`, run: vi.fn() }
        ];
        renderPanel({ tasks });

        const search = screen.getByLabelText(baseEn.devPanel.tasks.searchPlaceholder);
        await user.type(search, `seed`);
        expect(screen.getByText(`Seed database`)).toBeInTheDocument();
        expect(screen.queryByText(`Clear cache`)).not.toBeInTheDocument();
        expect(screen.getByTestId(`devtools-tasks-count`)).toHaveTextContent(`1 tasks`);

        await user.clear(search);
        await user.type(search, `nomatch`);
        // The no-results copy interpolates the query verbatim.
        expect(screen.getByText(`No tasks found matching “nomatch”`)).toBeInTheDocument();
    });

    it(`transitions a task idle → running → success when run resolves`, async () => {
        const user = userEvent.setup();
        const gate = defer();
        const tasks: DevToolsRunnable[] = [
            { id: `t1`, name: `Long task`, run: () => gate.promise }
        ];
        renderPanel({ tasks });

        const row = rowFor(`Long task`);
        expect(within(row).getByLabelText(baseEn.devPanel.status.idle)).toBeInTheDocument();

        await user.click(within(row).getByRole(`button`, { name: /Run task/ }));
        await waitFor(() =>
            expect(within(row).getByLabelText(baseEn.devPanel.status.running)).toBeInTheDocument()
        );

        gate.resolve();
        await waitFor(() =>
            expect(within(row).getByLabelText(baseEn.devPanel.status.success)).toBeInTheDocument()
        );
    });

    it(`shows the error status and message when a task rejects`, async () => {
        const user = userEvent.setup();
        const gate = defer();
        const tasks: DevToolsRunnable[] = [
            { id: `t1`, name: `Failing task`, run: () => gate.promise }
        ];
        renderPanel({ tasks });

        const row = rowFor(`Failing task`);
        await user.click(within(row).getByRole(`button`, { name: /Run task/ }));

        gate.reject(new Error(`boom: connection refused`));
        await waitFor(() =>
            expect(within(row).getByLabelText(baseEn.devPanel.status.error)).toBeInTheDocument()
        );
        expect(within(row).getByRole(`alert`)).toHaveTextContent(`boom: connection refused`);
    });

    it(`Run All runs every visible task`, async () => {
        const user = userEvent.setup();
        const runA = vi.fn().mockResolvedValue(undefined);
        const runB = vi.fn().mockResolvedValue(undefined);
        const tasks: DevToolsRunnable[] = [
            { id: `a`, name: `Task A`, run: runA },
            { id: `b`, name: `Task B`, run: runB }
        ];
        renderPanel({ tasks });

        await user.click(screen.getByRole(`button`, { name: baseEn.devPanel.tasks.runAllButton }));
        await waitFor(() => {
            expect(runA).toHaveBeenCalledTimes(1);
            expect(runB).toHaveBeenCalledTimes(1);
        });
    });

    it(`sequential mode does not start test B before test A resolves`, async () => {
        const user = userEvent.setup();
        const gateA = defer();
        const runA = vi.fn(() => gateA.promise);
        const runB = vi.fn().mockResolvedValue(undefined);
        const apiTests: DevToolsRunnable[] = [
            { id: `a`, name: `Test A`, run: runA },
            { id: `b`, name: `Test B`, run: runB }
        ];
        renderPanel({ apiTests });

        // Default run mode is sequential.
        await user.click(
            screen.getByRole(`button`, { name: baseEn.devPanel.apiTests.runAllButton })
        );
        await waitFor(() => expect(runA).toHaveBeenCalledTimes(1));
        // B must NOT have started while A is still pending.
        expect(runB).not.toHaveBeenCalled();

        gateA.resolve();
        await waitFor(() => expect(runB).toHaveBeenCalledTimes(1));
        // Let both success-status updates settle inside the test.
        await waitFor(() =>
            expect(
                within(rowFor(`Test B`)).getByLabelText(baseEn.devPanel.status.success)
            ).toBeInTheDocument()
        );
    });

    it(`parallel mode starts both tests before either resolves`, async () => {
        const user = userEvent.setup();
        const gateA = defer();
        const gateB = defer();
        const runA = vi.fn(() => gateA.promise);
        const runB = vi.fn(() => gateB.promise);
        const apiTests: DevToolsRunnable[] = [
            { id: `a`, name: `Test A`, run: runA },
            { id: `b`, name: `Test B`, run: runB }
        ];
        renderPanel({ apiTests });

        // Switch to parallel via the run-mode picker.
        await user.click(
            screen.getByRole(`button`, { name: baseEn.devPanel.apiTests.runMode.parallel })
        );
        await user.click(
            screen.getByRole(`button`, { name: baseEn.devPanel.apiTests.runAllButton })
        );

        // Both started while both are still pending.
        await waitFor(() => {
            expect(runA).toHaveBeenCalledTimes(1);
            expect(runB).toHaveBeenCalledTimes(1);
        });

        // Drain both so the resulting success-status state updates settle
        // inside the test (no act() warning about post-test updates).
        gateA.resolve();
        gateB.resolve();
        await waitFor(() => {
            expect(
                within(rowFor(`Test A`)).getByLabelText(baseEn.devPanel.status.success)
            ).toBeInTheDocument();
            expect(
                within(rowFor(`Test B`)).getByLabelText(baseEn.devPanel.status.success)
            ).toBeInTheDocument();
        });
    });

    it(`reads tasks from the devTools context config when no prop override is given`, () => {
        renderPanel({}, { tasks: [{ id: `ctx`, name: `Context task`, run: vi.fn() }] });
        expect(screen.getByText(`Context task`)).toBeInTheDocument();
    });
});
