import * as React from "react";
import CodeViewer from "../../../lib/components/code/codeViewer/CodeViewer";
import ExpandableCode from "../../../lib/components/code/expandableCode/ExpandableCode";
import { type PageIndexItem } from "../../../lib/components/navigation/pageIndex/PageIndex";
import { MowsContext } from "../../../lib/lib/mowsContext/MowsContext";
import { CommandBlock } from "../harness/docPage/CommandBlock";
import { ExampleCard } from "../harness/ExampleCard";
import {
    BehaviourList,
    type BehaviourEntry,
    DocPage,
    DocSection,
    DocSubsection,
    InstallationTabs,
    ManualStep,
    ManualSteps,
    PropTable,
    type PropRow
} from "../harness/docPage";
import { devToolsPanelExampleById } from "./index";

const ANCHOR = {
    installation: `installation`,
    examples: `examples`,
    default: `examples-default`,
    empty: `examples-empty`,
    usage: `usage`,
    composition: `composition`,
    rtl: `rtl`,
    definedBehaviour: `defined-behaviour`,
    apiReference: `api-reference`
} as const;

const PACKAGE_INSTALL = `add @my-own-web-services/react-components`;

const USAGE_SNIPPET = `import { MowsProvider, ModalHandler, CoreActionIds } from "@my-own-web-services/react-components";

// Register runnables on the provider; the ModalHandler renders the panel.
<MowsProvider
    storagePrefix="myapp"
    devTools={{
        tasks: [
            { id: "seed", name: "Seed database", run: () => seedDb() }
        ],
        apiTests: [
            { id: "health", name: "GET /health", run: () => fetch("/health") }
        ]
    }}
>
    <App />
    <ModalHandler />
</MowsProvider>

// Open it from anywhere with access to the action manager:
actionManager.dispatchAction(CoreActionIds.OPEN_DEV_TOOLS);`;

const COMPOSITION_SNIPPET = `// DevToolsPanel is registered by the lib's ModalHandler under the
// 'devTools' modal key, so the typical wiring is: register runnables on
// <MowsProvider>, mount <ModalHandler />, and open the modal via the
// primary menu, command palette, or CoreActionIds.OPEN_DEV_TOOLS.

// To replace the whole modal (e.g. an app-specific dev panel), pass an
// entry under the same key via ModalHandler's extraModals — extra
// entries win over the core ones for a matching key:

import { ModalHandler, CoreModalTypes } from "@my-own-web-services/react-components";

<ModalHandler
    extraModals={{
        [CoreModalTypes.devTools]: {
            component: () => <MyOwnDevPanelDialog />
        }
    }}
/>`;

const PANEL_PROPS: PropRow[] = [
    {
        name: `className`,
        type: `string`,
        default: `—`,
        description: `Extra classes on the outer wrapper.`
    },
    {
        name: `style`,
        type: `CSSProperties`,
        default: `—`,
        description: `Inline style on the outer wrapper.`
    },
    {
        name: `tasks`,
        type: `DevToolsRunnable[]`,
        default: `context config`,
        description: `Overrides the tasks from the devTools context config. Used by docs examples that mount the panel without a configured provider.`
    },
    {
        name: `apiTests`,
        type: `DevToolsRunnable[]`,
        default: `context config`,
        description: `Overrides the API tests from the devTools context config.`
    }
];

const RUNNABLE_PROPS: PropRow[] = [
    {
        name: `id`,
        type: `string`,
        default: `—`,
        description: `Stable id, unique within its list (used as the React key).`
    },
    {
        name: `name`,
        type: `string`,
        default: `—`,
        description: `Developer-facing label. Not translated — authored by the app developer for its own debugging surface, like action ids.`
    },
    {
        name: `description`,
        type: `string`,
        default: `—`,
        description: `Optional developer-facing detail line. Not translated.`
    },
    {
        name: `run`,
        type: `() => void | Promise<void>`,
        default: `—`,
        description: `Runs the task/test. Sync or async; a rejected promise / thrown error surfaces as the error status without crashing the panel.`
    }
];

const CONFIG_PROPS: PropRow[] = [
    {
        name: `tasks`,
        type: `DevToolsRunnable[]`,
        default: `—`,
        description: `Development tasks (seed data, cache resets, feature-flag toggles).`
    },
    {
        name: `apiTests`,
        type: `DevToolsRunnable[]`,
        default: `—`,
        description: `API integration tests (endpoint smoke tests, auth round-trips).`
    }
];

const useDocStrings = () => {
    const mowsContext = React.useContext(MowsContext);
    if (!mowsContext) {
        throw new Error(`<DevToolsPanelDocPage> must be rendered inside <MowsProvider>`);
    }
    return mowsContext.t.example.examples.devToolsPanel;
};

type Strings = ReturnType<typeof useDocStrings>;

const buildIndexItems = (t: Strings): PageIndexItem[] => {
    const doc = t.doc;
    return [
        { id: ANCHOR.installation, label: doc.installation.title },
        {
            id: ANCHOR.examples,
            label: doc.examples.title,
            children: [
                { id: ANCHOR.default, label: doc.examples.default.title },
                { id: ANCHOR.empty, label: doc.examples.empty.title }
            ]
        },
        { id: ANCHOR.usage, label: doc.usage.title },
        { id: ANCHOR.composition, label: doc.composition.title },
        { id: ANCHOR.rtl, label: doc.rtl.title },
        { id: ANCHOR.definedBehaviour, label: doc.definedBehaviour.title },
        { id: ANCHOR.apiReference, label: doc.apiReference.title }
    ];
};

const TEST_FILE = `lib/components/appShell/devTools/DevToolsPanel.test.tsx`;

const buildBehaviourEntries = (
    statements: Strings[`doc`][`definedBehaviour`][`statements`]
): BehaviourEntry[] => [
    {
        statement: statements.threeSections,
        testFile: TEST_FILE,
        testName: `renders the tasks, api-tests and logging sections`,
        testLine: 54
    },
    {
        statement: statements.emptyState,
        testFile: TEST_FILE,
        testName: `renders the empty state when nothing is registered`,
        testLine: 66
    },
    {
        statement: statements.countInterpolates,
        testFile: TEST_FILE,
        testName: `interpolates the tasks count with the number of visible tasks`,
        testLine: 75
    },
    {
        statement: statements.searchFilters,
        testFile: TEST_FILE,
        testName: `filters tasks by the search box and shows the query when nothing matches`,
        testLine: 84
    },
    {
        statement: statements.runSuccess,
        testFile: TEST_FILE,
        testName: `transitions a task idle → running → success when run resolves`,
        testLine: 104
    },
    {
        statement: statements.runError,
        testFile: TEST_FILE,
        testName: `shows the error status and message when a task rejects`,
        testLine: 126
    },
    {
        statement: statements.runAll,
        testFile: TEST_FILE,
        testName: `Run All runs every visible task`,
        testLine: 144
    },
    {
        statement: statements.sequentialOrder,
        testFile: TEST_FILE,
        testName: `sequential mode does not start test B before test A resolves`,
        testLine: 161
    },
    {
        statement: statements.parallelOrder,
        testFile: TEST_FILE,
        testName: `parallel mode starts both tests before either resolves`,
        testLine: 190
    },
    {
        statement: statements.contextConfig,
        testFile: TEST_FILE,
        testName: `reads tasks from the devTools context config when no prop override is given`,
        testLine: 230
    }
];

export const DevToolsPanelDocPage = () => {
    const t = useDocStrings();
    const doc = t.doc;
    const indexItems = React.useMemo(() => buildIndexItems(t), [t]);
    const behaviourEntries = React.useMemo(
        () => buildBehaviourEntries(doc.definedBehaviour.statements),
        [doc.definedBehaviour.statements]
    );

    return (
        <DocPage indexItems={indexItems}>
            <DocSection id={ANCHOR.installation} title={doc.installation.title}>
                <InstallationTabs
                    commandTabLabel={doc.installation.commandTab}
                    manualTabLabel={doc.installation.manualTab}
                    command={PACKAGE_INSTALL}
                    manual={
                        <ManualSteps>
                            <ManualStep stepNumber={1}>
                                <p className={`text-sm`}>{doc.installation.manualStep1}</p>
                                <CommandBlock command={PACKAGE_INSTALL} />
                            </ManualStep>
                            <ManualStep stepNumber={2}>
                                <p className={`text-sm`}>{doc.installation.manualStep2}</p>
                                <ExpandableCode>
                                    <CodeViewer
                                        code={USAGE_SNIPPET}
                                        language={`tsx`}
                                        fitContent
                                    />
                                </ExpandableCode>
                            </ManualStep>
                            <ManualStep stepNumber={3} isLast>
                                <p className={`text-sm`}>{doc.installation.manualStep3}</p>
                            </ManualStep>
                        </ManualSteps>
                    }
                />
            </DocSection>

            <DocSection id={ANCHOR.examples} title={doc.examples.title}>
                <div className={`flex flex-col gap-10`}>
                    <DocSubsection
                        id={ANCHOR.default}
                        title={doc.examples.default.title}
                        description={doc.examples.default.description}
                    >
                        <ExampleCard
                            example={devToolsPanelExampleById(`default`)}
                            hideHeader
                        />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.empty}
                        title={doc.examples.empty.title}
                        description={doc.examples.empty.description}
                    >
                        <ExampleCard example={devToolsPanelExampleById(`empty`)} hideHeader />
                    </DocSubsection>
                </div>
            </DocSection>

            <DocSection id={ANCHOR.usage} title={doc.usage.title} description={doc.usage.body}>
                <ExpandableCode>
                    <CodeViewer code={USAGE_SNIPPET} language={`tsx`} fitContent />
                </ExpandableCode>
            </DocSection>

            <DocSection
                id={ANCHOR.composition}
                title={doc.composition.title}
                description={doc.composition.body}
            >
                <ExpandableCode>
                    <CodeViewer code={COMPOSITION_SNIPPET} language={`tsx`} fitContent />
                </ExpandableCode>
            </DocSection>

            <DocSection id={ANCHOR.rtl} title={doc.rtl.title} description={doc.rtl.body}>
                <ExampleCard example={devToolsPanelExampleById(`rtl`)} hideHeader />
            </DocSection>

            <DocSection
                id={ANCHOR.definedBehaviour}
                title={doc.definedBehaviour.title}
                description={doc.definedBehaviour.intro}
            >
                <BehaviourList
                    entries={behaviourEntries}
                    verifiedByLabel={doc.definedBehaviour.verifiedBy}
                />
            </DocSection>

            <DocSection
                id={ANCHOR.apiReference}
                title={doc.apiReference.title}
                description={doc.apiReference.intro}
            >
                <div className={`flex flex-col gap-8`}>
                    <PropTable heading={`<DevToolsPanel>`} rows={PANEL_PROPS} />
                    <PropTable heading={`DevToolsConfig`} rows={CONFIG_PROPS} />
                    <PropTable heading={`DevToolsRunnable`} rows={RUNNABLE_PROPS} />
                </div>
            </DocSection>
        </DocPage>
    );
};

export default DevToolsPanelDocPage;
