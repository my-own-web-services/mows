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
import { keyComboRecorderExampleById } from "./index";

const ANCHOR = {
    installation: `installation`,
    usage: `usage`,
    composition: `composition`,
    examples: `examples`,
    default: `examples-default`,
    rtl: `rtl`,
    definedBehaviour: `defined-behaviour`,
    apiReference: `api-reference`
} as const;

const PACKAGE_INSTALL = `add @my-own-web-services/react-components`;

const USAGE_SNIPPET = `import { KeyComboRecorder } from "@my-own-web-services/react-components";

<KeyComboRecorder onCombo={(combo) => console.log(combo)} />`;

const COMPOSITION_SNIPPET = `// KeyComboRecorder formats key combos with the same HotkeyManager the
// rest of the app uses, so the strings it emits are directly compatible
// with HotkeyManager.setHotkey() and the KeyComboDisplay primitive.

const [combo, setCombo] = useState<string | null>(null);

<KeyComboRecorder onCombo={setCombo} />
{combo && <KeyComboDisplay keyCombo={combo} />}

// Standalone modifier releases are captured too — a Shift down/up with
// no other key in between yields the string "shift".`;

const PROPS: PropRow[] = [
    { name: `onCombo`, type: `(combo: string) => void`, default: `—`, description: `Fires for every captured combo — real combos on keydown and standalone modifier releases on keyup. Combo strings use HotkeyManager.formatKeyCombo().` },
    { name: `className`, type: `string`, default: `—`, description: `Extra classes on the outer wrapper.` },
    { name: `style`, type: `CSSProperties`, default: `—`, description: `Inline style on the outer wrapper.` }
];

const useDocStrings = () => {
    const mowsContext = React.useContext(MowsContext);
    if (!mowsContext) throw new Error(`<KeyComboRecorderDocPage> must be rendered inside <MowsProvider>`);
    return mowsContext.t.example.examples.keyComboRecorder;
};

type Strings = ReturnType<typeof useDocStrings>;

const buildIndexItems = (t: Strings): PageIndexItem[] => {
    const doc = t.doc;
    return [
        { id: ANCHOR.installation, label: doc.installation.title },
        {
            id: ANCHOR.examples,
            label: doc.examples.title,
            children: [{ id: ANCHOR.default, label: doc.examples.default.title }]
        },
        { id: ANCHOR.usage, label: doc.usage.title },
        { id: ANCHOR.composition, label: doc.composition.title },
        { id: ANCHOR.rtl, label: doc.rtl.title },
        { id: ANCHOR.definedBehaviour, label: doc.definedBehaviour.title },
        { id: ANCHOR.apiReference, label: doc.apiReference.title }
    ];
};

const TEST_FILE = `lib/components/actions/keyComboRecorder/KeyComboRecorder.test.tsx`;

const buildBehaviourEntries = (
    statements: Strings[`doc`][`definedBehaviour`][`statements`]
): BehaviourEntry[] => [
    { statement: statements.startsIdle, testFile: TEST_FILE, testName: `renders the start button and hint copy before recording`, testLine: 28 },
    { statement: statements.togglesListening, testFile: TEST_FILE, testName: `flips to a stop button + listening indicator once recording starts`, testLine: 37 },
    { statement: statements.capturesCombo, testFile: TEST_FILE, testName: `captures a real combo as a list entry and fires onCombo`, testLine: 49 },
    { statement: statements.capturesModifier, testFile: TEST_FILE, testName: `captures a standalone modifier release (Shift down → Shift up with no key in between)`, testLine: 65 },
    { statement: statements.escapeStops, testFile: TEST_FILE, testName: `Escape stops recording instead of being captured (keyboard escape hatch, WCAG 2.1.2)`, testLine: 77 },
    { statement: statements.announcesCaptures, testFile: TEST_FILE, testName: `announces captured combos through a polite live region (a11y)`, testLine: 109 },
    { statement: statements.clearResets, testFile: TEST_FILE, testName: `clear button resets the captured list`, testLine: 121 }
];

export const KeyComboRecorderDocPage = () => {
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
                        <ExampleCard example={keyComboRecorderExampleById(`default`)} hideHeader />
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
                <PropTable heading={`<KeyComboRecorder>`} rows={PROPS} />
            </DocSection>
        </DocPage>
    );
};

export default KeyComboRecorderDocPage;
