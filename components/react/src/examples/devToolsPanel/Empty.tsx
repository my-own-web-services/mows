import DevToolsPanel from "../../../lib/components/appShell/devTools/DevToolsPanel";
import type { ExampleModule } from "../harness/types";

/**
 * Unconfigured panel — no tasks or API tests registered. Both sections
 * render their empty state explaining how to register runnables via the
 * `devTools` prop on `<MowsProvider>`. The logging section still renders.
 */
const Example = () => {
    return (
        <div className={`bg-card max-h-[600px] overflow-y-auto rounded-md border`}>
            <DevToolsPanel tasks={[]} apiTests={[]} />
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.devToolsPanel.empty,
    Example
};

export default module;
