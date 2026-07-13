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
import { floorplanEditorExampleById } from "./index";

const ANCHOR = {
    installation: `installation`,
    examples: `examples`,
    default: `examples-default`,
    usage: `usage`,
    composition: `composition`,
    definedBehaviour: `defined-behaviour`,
    apiReference: `api-reference`
} as const;

const PACKAGE_INSTALL = `add @my-own-web-services/react-components`;

const USAGE_SNIPPET = `import { useState } from "react";
import {
    FloorplanEditor,
    createDocument,
    createLevel,
    type FloorplanDocument
} from "@my-own-web-services/react-components";

const Example = () => {
    const [doc, setDoc] = useState<FloorplanDocument>(() =>
        createDocument([createLevel({ name: "Ground floor" })])
    );

    return (
        <div className="h-[32rem]">
            <FloorplanEditor value={doc} onChange={(next) => setDoc(next)} />
        </div>
    );
};`;

const COMPOSITION_SNIPPET = `// Doors and windows anchor to a wall by { wallId, segment, offset } —
// metres from that segment's start vertex — so moving a wall vertex
// carries its openings along. Mint the wall id first and reuse it.
const wallId = newId();
const level = createLevel({
    name: "Ground floor",
    elements: [
        {
            id: wallId,
            kind: "wall",
            zOrder: 0,
            points: [[2, 2], [12, 2], [12, 9], [2, 9]],
            closed: true,
            thickness: 0.24,
            height: 2.7,
            baseHeight: 0
        },
        {
            id: newId(),
            kind: "door",
            zOrder: 1,
            wall: { wallId, segment: 0, offset: 2 },
            width: 0.9,
            height: 2.1,
            hinge: "start",
            swingSide: "left"
        }
    ]
});`;

const PROPS: PropRow[] = [
    { name: `value`, type: `FloorplanDocument`, default: `—`, description: `Required. The controlled document — levels and their wall / door / window / zone / stairs / fixture elements. The editor never keeps its own copy.` },
    { name: `onChange`, type: `(next, change: FloorplanChange) => void`, default: `—`, description: `Required. Fires on every mutation with the next document and a delta descriptor (element add / update / remove, background, level, or replace). Persist it.` },
    { name: `levelId`, type: `string`, default: `first level`, description: `The active storey. Controlled when provided (pair with onLevelChange); otherwise the editor tracks it internally.` },
    { name: `onLevelChange`, type: `(levelId: string) => void`, default: `—`, description: `Fires when the active level changes.` },
    { name: `customElements`, type: `CustomElementDefinition[]`, default: `—`, description: `Host-registered domain element kinds (e.g. restaurant tables), rendered in the palette and on the canvas; unregistered kinds round-trip untouched.` },
    { name: `selectedIds`, type: `string[]`, default: `internal`, description: `Controlled selection. Pair with onSelectionChange; omit to let the editor own it.` },
    { name: `onSelectionChange`, type: `(ids: string[]) => void`, default: `—`, description: `Fires when the selection changes.` },
    { name: `editorId`, type: `string`, default: `—`, description: `Disambiguates the undo action of multiple concurrent editor instances so two mounted editors don't share one action id.` },
    { name: `readOnly`, type: `boolean`, default: `false`, description: `Disables editing and the Space-pan shortcut; wheel zoom and middle-drag navigation stay available.` },
    { name: `className`, type: `string`, default: `—`, description: `Extra classes on the editor root — give it a height, it fills its parent.` }
];

const TEST_FILE = `lib/components/editor/floorplanEditor/FloorplanEditor.test.tsx`;

const useDocStrings = () => {
    const mowsContext = React.useContext(MowsContext);
    if (!mowsContext) {
        throw new Error(`<FloorplanEditorDocPage> must be rendered inside <MowsProvider>`);
    }
    return mowsContext.t.example.examples.floorplanEditor;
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
        { id: ANCHOR.definedBehaviour, label: doc.definedBehaviour.title },
        { id: ANCHOR.apiReference, label: doc.apiReference.title }
    ];
};

const buildBehaviourEntries = (
    statements: Strings[`doc`][`definedBehaviour`][`statements`]
): BehaviourEntry[] => [
    { statement: statements.rendersStage, testFile: TEST_FILE, testName: `renders the stage with the select tool armed`, testLine: 51 },
    { statement: statements.wheelZoom, testFile: TEST_FILE, testName: `wheel-zooms at the cursor and keeps that world point stationary`, testLine: 58 },
    { statement: statements.panTool, testFile: TEST_FILE, testName: `pans with the pan tool by the dragged distance`, testLine: 77 },
    { statement: statements.middleDrag, testFile: TEST_FILE, testName: `pans with the middle button while the select tool stays armed`, testLine: 100 },
    { statement: statements.spacePan, testFile: TEST_FILE, testName: `holding Space shows the hand and drag-pans with any tool`, testLine: 116 },
    { statement: statements.spacePanFocusGuard, testFile: TEST_FILE, testName: `never engages Space-pan while an interactive control has focus`, testLine: 140 }
];

export const FloorplanEditorDocPage = () => {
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
                        <ExampleCard example={floorplanEditorExampleById(`default`)} hideHeader />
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
                <PropTable heading={`<FloorplanEditor>`} rows={PROPS} />
            </DocSection>
        </DocPage>
    );
};

export default FloorplanEditorDocPage;
