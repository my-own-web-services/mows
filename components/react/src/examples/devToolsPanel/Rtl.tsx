import DevToolsPanel from "../../../lib/components/appShell/devTools/DevToolsPanel";
import type { DevToolsRunnable } from "../../../lib/lib/mowsContext/devTools";
import type { ExampleModule } from "../harness/types";

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const tasks: DevToolsRunnable[] = [
    {
        id: `seed-db`,
        name: `Seed database`,
        description: `Populate the local dev database.`,
        run: () => wait(400)
    }
];

const apiTests: DevToolsRunnable[] = [
    {
        id: `health`,
        name: `GET /health`,
        run: () => wait(400)
    }
];

/**
 * The panel under `dir="rtl"`. Row content is laid out with flex gap, not
 * directional margins, so the status badge, Run button, and search field
 * mirror correctly without any layout fix.
 */
const Example = () => {
    return (
        <div dir={`rtl`} className={`bg-card max-h-[600px] overflow-y-auto rounded-md border`}>
            <DevToolsPanel tasks={tasks} apiTests={apiTests} />
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.devToolsPanel.rtl,
    Example
};

export default module;
