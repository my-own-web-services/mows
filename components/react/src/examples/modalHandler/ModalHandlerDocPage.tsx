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
import { modalHandlerExampleById } from "./index";

const ANCHOR = {
    installation: `installation`,
    usage: `usage`,
    composition: `composition`,
    examples: `examples`,
    default: `examples-default`,
    imperative: `examples-imperative`,
    rtl: `rtl`,
    definedBehaviour: `defined-behaviour`,
    apiReference: `api-reference`
} as const;

const PACKAGE_INSTALL = `add @my-own-web-services/react-components`;

const USAGE_SNIPPET = `import { ModalHandler } from "@my-own-web-services/react-components";

// Mount once globally inside <MowsProvider>.
<ModalHandler />`;

const COMPOSITION_SNIPPET = `// ModalHandler reads MowsContext.currentlyOpenModal and renders the
// matching dialog. The core modals (theme / language / keyboard shortcuts
// / code-theme / settings) are built in. Pass extraModals to register
// app-specific dialogs.

<ModalHandler
    extraModals={{
        confirmDelete: { component: () => <ConfirmDeleteDialog /> }
    }}
/>

// Open programmatically:
mowsContext.changeActiveModal("confirmDelete");`;

const PROPS: PropRow[] = [
    { name: `extraModals`, type: `Record<string, ModalEntry>`, default: `—`, description: `Register app-specific dialogs keyed by an arbitrary id; activate them via changeActiveModal(id).` },
    { name: `className`, type: `string`, default: `—`, description: `Extra classes on the dialog root.` },
    { name: `style`, type: `CSSProperties`, default: `—`, description: `Inline style on the dialog root.` }
];

const useDocStrings = () => {
    const mowsContext = React.useContext(MowsContext);
    if (!mowsContext) throw new Error(`<ModalHandlerDocPage> must be rendered inside <MowsProvider>`);
    return mowsContext.t.example.examples.modalHandler;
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
                { id: ANCHOR.imperative, label: doc.examples.imperative.title }
            ]
        },
        { id: ANCHOR.usage, label: doc.usage.title },
        { id: ANCHOR.composition, label: doc.composition.title },
        { id: ANCHOR.rtl, label: doc.rtl.title },
        { id: ANCHOR.definedBehaviour, label: doc.definedBehaviour.title },
        { id: ANCHOR.apiReference, label: doc.apiReference.title },
    ];
};

const TEST_FILE = `lib/components/appShell/modalHandler/ModalHandler.test.tsx`;

const buildBehaviourEntries = (
    statements: Strings[`doc`][`definedBehaviour`][`statements`]
): BehaviourEntry[] => [
    { statement: statements.invisibleWhenNoModal, testFile: TEST_FILE, testName: `renders nothing visible when no modal is active`, testLine: 58 },
    { statement: statements.themeSelector, testFile: TEST_FILE, testName: `renders the theme-selector dialog when modal=themeSelector`, testLine: 67 },
    { statement: statements.languageSelector, testFile: TEST_FILE, testName: `renders the language-selector dialog when modal=languageSelector`, testLine: 78 },
    { statement: statements.keyboardShortcutEditor, testFile: TEST_FILE, testName: `renders the keyboard-shortcut editor when modal=keyboardShortcutEditor`, testLine: 88 },
    { statement: statements.customModal, testFile: TEST_FILE, testName: `renders a custom modal via extraModals`, testLine: 110 },
    { statement: statements.imperativeConfirm, testFile: TEST_FILE, testName: `requestConfirm resolves true after clicking the confirm button`, testLine: 135 },
    { statement: statements.imperativeAlert, testFile: TEST_FILE, testName: `requestAlert resolves after clicking dismiss`, testLine: 153 },
    { statement: statements.imperativePrompt, testFile: TEST_FILE, testName: `requestPrompt resolves with the entered value`, testLine: 170 },
    { statement: statements.imperativeQueue, testFile: TEST_FILE, testName: `queued imperative requests are shown one at a time`, testLine: 190 }
];

export const ModalHandlerDocPage = () => {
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
                                    <CodeViewer code={USAGE_SNIPPET} language={`tsx`} fitContent />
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
                        <ExampleCard example={modalHandlerExampleById(`default`)} hideHeader />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.imperative}
                        title={doc.examples.imperative.title}
                        description={doc.examples.imperative.description}
                    >
                        <ExampleCard example={modalHandlerExampleById(`imperative`)} hideHeader />
                    </DocSubsection>
                </div>
            </DocSection>

            <DocSection id={ANCHOR.usage} title={doc.usage.title} description={doc.usage.body}>
                <ExpandableCode>
                    <CodeViewer code={USAGE_SNIPPET} language={`tsx`} fitContent />
                </ExpandableCode>
            </DocSection>

            <DocSection id={ANCHOR.composition} title={doc.composition.title} description={doc.composition.body}>
                <ExpandableCode>
                    <CodeViewer code={COMPOSITION_SNIPPET} language={`tsx`} fitContent />
                </ExpandableCode>
            </DocSection>

            <DocSection id={ANCHOR.rtl} title={doc.rtl.title} description={doc.rtl.body} />

            <DocSection
                id={ANCHOR.definedBehaviour}
                title={doc.definedBehaviour.title}
                description={doc.definedBehaviour.intro}
            >
                <BehaviourList entries={behaviourEntries} verifiedByLabel={doc.definedBehaviour.verifiedBy} />
            </DocSection>

            <DocSection id={ANCHOR.apiReference} title={doc.apiReference.title} description={doc.apiReference.intro}>
                <PropTable heading={`<ModalHandler>`} rows={PROPS} />
            </DocSection>
        </DocPage>
    );
};

export default ModalHandlerDocPage;
