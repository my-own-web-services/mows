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
import { sliderFieldExampleById } from "./index";

const ANCHOR = {
    installation: `installation`,
    usage: `usage`,
    composition: `composition`,
    examples: `examples`,
    default: `examples-default`,
    scrub: `examples-scrub`,
    rtl: `rtl`,
    definedBehaviour: `defined-behaviour`,
    apiReference: `api-reference`
} as const;

const PACKAGE_INSTALL = `add @my-own-web-services/react-components`;

const USAGE_SNIPPET = `import { SliderField } from "@my-own-web-services/react-components";

const [exposure, setExposure] = useState(0);

<SliderField
    label="Exposure"
    value={exposure}
    onChange={setExposure}
    min={-1}
    max={1}
    step={0.01}
    resetValue={0}
    format={(v) => (v > 0 ? "+" : "") + v.toFixed(2)}
/>`;

const COMPOSITION_SNIPPET = `// The value on the right is BOTH editable (click to type an exact value,
// Enter / blur commits, Esc cancels) AND scrubbable (drag left/right,
// Photoshop "scrubby slider"). Double-clicking the slider or the value
// resets to resetValue. scrubStep controls the value change per pixel dragged.

<SliderField
    label="Quality"
    value={quality}
    onChange={setQuality}
    min={0}
    max={100}
    step={1}
    scrubStep={1}
    resetValue={50}
    format={(v) => \`\${v}%\`}
/>`;

const PROPS: PropRow[] = [
    { name: `value`, type: `number`, default: `—`, description: `Required. The current value (controlled).` },
    { name: `onChange`, type: `(value: number) => void`, default: `—`, description: `Required. Fires with the next value on slider drag, value-field scrub, or text edit.` },
    { name: `label`, type: `string`, default: `—`, description: `Label shown above the slider. Also names the slider + value field for screen readers.` },
    { name: `min`, type: `number`, default: `0`, description: `Minimum value.` },
    { name: `max`, type: `number`, default: `1`, description: `Maximum value.` },
    { name: `step`, type: `number`, default: `0.01`, description: `Snap increment; typed and scrubbed values are quantized to it.` },
    { name: `resetValue`, type: `number`, default: `—`, description: `Double-clicking the slider or the value field resets to this value.` },
    { name: `format`, type: `(value: number) => string`, default: `String(value)`, description: `Format the value for display, e.g. (v) => v.toFixed(2).` },
    { name: `parse`, type: `(text: string) => number | null`, default: `parseFloat`, description: `Parse typed text back to a number; return null to reject.` },
    { name: `scrubStep`, type: `number`, default: `step`, description: `Value change per pixel dragged horizontally on the value field.` },
    { name: `disabled`, type: `boolean`, default: `false`, description: `Disable the slider and value field.` },
    { name: `ariaLabel`, type: `string`, default: `—`, description: `aria-label for the slider when label is omitted.` },
    { name: `className`, type: `string`, default: `—`, description: `Extra classes on the wrapper.` }
];

const useDocStrings = () => {
    const mowsContext = React.useContext(MowsContext);
    if (!mowsContext) throw new Error(`<SliderFieldDocPage> must be rendered inside <MowsProvider>`);
    return mowsContext.t.example.examples.sliderField;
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
                { id: ANCHOR.scrub, label: doc.examples.scrub.title }
            ]
        },
        { id: ANCHOR.usage, label: doc.usage.title },
        { id: ANCHOR.composition, label: doc.composition.title },
        { id: ANCHOR.rtl, label: doc.rtl.title },
        { id: ANCHOR.definedBehaviour, label: doc.definedBehaviour.title },
        { id: ANCHOR.apiReference, label: doc.apiReference.title }
    ];
};

const TEST_FILE = `lib/components/input/sliderField/SliderField.test.tsx`;

const buildBehaviourEntries = (
    statements: Strings[`doc`][`definedBehaviour`][`statements`]
): BehaviourEntry[] => [
    { statement: statements.rendersLabelValue, testFile: TEST_FILE, testName: `renders the label and the formatted value`, testLine: 9 },
    { statement: statements.scrubsOnDrag, testFile: TEST_FILE, testName: `scrubs the value when dragging horizontally over the value field`, testLine: 17 },
    { statement: statements.clickEditsCommits, testFile: TEST_FILE, testName: `enters edit mode on a click (no drag) and commits a typed value on Enter`, testLine: 29 },
    { statement: statements.doubleClickResets, testFile: TEST_FILE, testName: `double-clicking the value resets to resetValue`, testLine: 41 },
    { statement: statements.clampsTypedValue, testFile: TEST_FILE, testName: `clamps and quantizes a typed value out of range`, testLine: 48 }
];

export const SliderFieldDocPage = () => {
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
                        <ExampleCard example={sliderFieldExampleById(`default`)} hideHeader />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.scrub}
                        title={doc.examples.scrub.title}
                        description={doc.examples.scrub.description}
                    >
                        <ExampleCard example={sliderFieldExampleById(`scrub`)} hideHeader />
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
                <PropTable heading={`<SliderField>`} rows={PROPS} />
            </DocSection>
        </DocPage>
    );
};

export default SliderFieldDocPage;
