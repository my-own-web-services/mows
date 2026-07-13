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
import { keyComboDisplayExampleById } from "./index";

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

const USAGE_SNIPPET = `import { KeyComboDisplay } from "@my-own-web-services/react-components";

<KeyComboDisplay keyCombo="mod+k" />`;

const COMPOSITION_SNIPPET = `// "mod" resolves to ⌘ on Mac, Ctrl elsewhere. The Windows / Linux variants
// of modifier keys (Ctrl, Alt, Meta) render as translated words; Mac-only
// glyphs (⌘, ⌃, ⌥) render as icons via MAC_MODIFIER_ICONS. Universal-icon
// keys (Enter, Tab, arrows, etc.) always render as Lucide icons.

<KeyComboDisplay keyCombo="mod+shift+p" />
<KeyComboDisplay keyCombo="alt+enter" />
<KeyComboDisplay keyCombo="escape" />`;

const PROPS: PropRow[] = [
    { name: `keyCombo`, type: `string`, default: `—`, description: `Required. A "+"-separated combo string ("mod+k", "alt+shift+p", "escape", …).` },
    { name: `className`, type: `string`, default: `—`, description: `Extra classes on the outer wrapper.` },
    { name: `style`, type: `CSSProperties`, default: `—`, description: `Inline style on the outer wrapper.` }
];

const useDocStrings = () => {
    const mowsContext = React.useContext(MowsContext);
    if (!mowsContext) throw new Error(`<KeyComboDisplayDocPage> must be rendered inside <MowsProvider>`);
    return mowsContext.t.example.examples.keyComboDisplay;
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
        { id: ANCHOR.apiReference, label: doc.apiReference.title },
    ];
};

const TEST_FILE = `lib/components/actions/keyComboDisplay/KeyComboDisplay.test.tsx`;

const buildBehaviourEntries = (
    statements: Strings[`doc`][`definedBehaviour`][`statements`]
): BehaviourEntry[] => [
    { statement: statements.eachSegmentKbd, testFile: TEST_FILE, testName: `renders each segment in its own <kbd>`, testLine: 25 },
    { statement: statements.alphaUppercased, testFile: TEST_FILE, testName: `renders alphabetic keys uppercased`, testLine: 31 },
    { statement: statements.modifiersTranslated, testFile: TEST_FILE, testName: `renders modifiers as translated words on non-Mac (default jsdom platform)`, testLine: 37 },
    { statement: statements.iconForUniversal, testFile: TEST_FILE, testName: `renders an icon for universal-icon keys (e.g. enter → arrow-return)`, testLine: 43 },
    { statement: statements.arrowupIcon, testFile: TEST_FILE, testName: `renders arrowup as an icon, not text`, testLine: 49 },
    { statement: statements.iconLabelledForSr, testFile: TEST_FILE, testName: `gives icon-only keycaps a visually-hidden text alternative (a11y)`, testLine: 55 },
    { statement: statements.plusSeparator, testFile: TEST_FILE, testName: `splits compound combos with a "+" separator between kbds`, testLine: 76 },
    { statement: statements.escapeWord, testFile: TEST_FILE, testName: `renders escape as a translated word`, testLine: 81 }
];

export const KeyComboDisplayDocPage = () => {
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
                        <ExampleCard example={keyComboDisplayExampleById(`default`)} hideHeader />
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
                <PropTable heading={`<KeyComboDisplay>`} rows={PROPS} />
            </DocSection>
        </DocPage>
    );
};

export default KeyComboDisplayDocPage;
