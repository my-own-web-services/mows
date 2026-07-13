import DevToolsPanel from "../../../lib/components/appShell/devTools/DevToolsPanel";
import type {
    DevToolsRunnable
} from "../../../lib/lib/mowsContext/devTools";
import type { ExampleModule } from "../harness/types";

/** Small helper: resolves after `ms`, so a demo runnable spends a visible
 * moment in the "running" state before settling. */
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const tasks: DevToolsRunnable[] = [
    {
        id: `seed-db`,
        name: `Seed database`,
        description: `Populate the local dev database with sample records.`,
        run: () => wait(600)
    },
    {
        id: `clear-cache`,
        name: `Clear cache`,
        description: `Drop the in-memory query cache.`,
        run: () => wait(300)
    },
    {
        id: `toggle-flags`,
        name: `Reset feature flags`,
        run: () => wait(400)
    }
];

const apiTests: DevToolsRunnable[] = [
    {
        id: `health`,
        name: `GET /health`,
        description: `Smoke-test the health endpoint.`,
        run: () => wait(500)
    },
    {
        id: `auth`,
        name: `POST /auth/refresh`,
        description: `Round-trip a token refresh.`,
        run: () => wait(700)
    },
    {
        id: `broken`,
        name: `GET /orders (expected failure)`,
        description: `Demonstrates the error state.`,
        run: async () => {
            await wait(500);
            throw new Error(`503 Service Unavailable`);
        }
    }
];

/**
 * Fully-populated panel — a handful of demo tasks plus API tests, one of
 * which fails so the error status + inline message are visible. The panel
 * is mounted directly with `tasks` / `apiTests` props (the docs-example
 * override) so the preview runs without a configured `<MowsProvider>`.
 */
const Example = () => {
    return (
        <div className={`bg-card max-h-[600px] overflow-y-auto rounded-md border`}>
            <DevToolsPanel tasks={tasks} apiTests={apiTests} />
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.devToolsPanel.default,
    Example
};

export default module;
