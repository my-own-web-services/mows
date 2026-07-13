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
import { imageEditorExampleById } from "./index";

const ANCHOR = {
    installation: `installation`,
    examples: `examples`,
    default: `examples-default`,
    usage: `usage`,
    composition: `composition`,
    rtl: `rtl`,
    definedBehaviour: `defined-behaviour`,
    apiReference: `api-reference`
} as const;

const PACKAGE_INSTALL = `add @my-own-web-services/react-components`;

const USAGE_SNIPPET = `import {
    ImageEditor,
    type ImageEdits
} from "@my-own-web-services/react-components";

const [edits, setEdits] = useState<ImageEdits>({});

// \`source\` is decoded by you (HTMLImageElement / HTMLCanvasElement / ImageData).
<ImageEditor source={source} edits={edits} onEditsChange={setEdits} />`;

const COMPOSITION_SNIPPET = `import {
    ImageEditor,
    type ImageEdits
} from "@my-own-web-services/react-components";

const [edits, setEdits] = useState<ImageEdits>(initialEdits);

<ImageEditor
    source={image}
    edits={edits}
    onEditsChange={(next) => {
        setEdits(next);
        persist(next);            // your storage / undo stack
    }}
    onExport={(blob) => upload(blob)}   // finished master, rendered client-side
    readOnly={isApproved}
    strings={t.imageEdit}               // optional: your i18n bundle
/>`;

interface PropDescriptions {
    readonly source: string;
    readonly edits: string;
    readonly onEditsChange: string;
    readonly readOnly: string;
    readonly onExport: string;
    readonly onError: string;
    readonly exportMime: string;
    readonly exportQuality: string;
    readonly strings: string;
    readonly storageNamespace: string;
    readonly className: string;
}

const buildPropRows = (d: PropDescriptions): PropRow[] => [
    {
        name: `source`,
        type: `HTMLImageElement | HTMLCanvasElement | ImageData`,
        default: `—`,
        description: d.source
    },
    { name: `edits`, type: `ImageEdits`, default: `—`, description: d.edits },
    {
        name: `onEditsChange`,
        type: `(next: ImageEdits) => void`,
        default: `—`,
        description: d.onEditsChange
    },
    { name: `readOnly`, type: `boolean`, default: `false`, description: d.readOnly },
    {
        name: `onExport`,
        type: `(blob: Blob, mime: string) => void`,
        default: `—`,
        description: d.onExport
    },
    {
        name: `onError`,
        type: `(message: string) => void`,
        default: `—`,
        description: d.onError
    },
    {
        name: `exportMime`,
        type: `string`,
        default: `"image/png"`,
        description: d.exportMime
    },
    {
        name: `exportQuality`,
        type: `number`,
        default: `—`,
        description: d.exportQuality
    },
    {
        name: `strings`,
        type: `Partial<ImageEditorStrings>`,
        default: `DEFAULT_IMAGE_EDITOR_STRINGS`,
        description: d.strings
    },
    {
        name: `storageNamespace`,
        type: `string`,
        default: `"mows-image-editor"`,
        description: d.storageNamespace
    },
    { name: `className`, type: `string`, default: `—`, description: d.className }
];

const useDocStrings = () => {
    const mowsContext = React.useContext(MowsContext);
    if (!mowsContext)
        throw new Error(`<ImageEditorDocPage> must be rendered inside <MowsProvider>`);
    return mowsContext.t.example.examples.imageEditor;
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

const TEST_FILE = `lib/components/input/imageEditor/ImageEditor.test.tsx`;

const buildBehaviourEntries = (
    statements: Strings[`doc`][`definedBehaviour`][`statements`]
): BehaviourEntry[] => [
    {
        statement: statements.rendersSurface,
        testFile: TEST_FILE,
        testName: `renders the editing surface with the editing sidebar shown directly (no FAB)`,
        testLine: 52
    },
    {
        statement: statements.spotPanel,
        testFile: TEST_FILE,
        testName: `shows the spot-removal panel on the Spot tab`,
        testLine: 61
    },
    {
        statement: statements.readOnlyHidesTools,
        testFile: TEST_FILE,
        testName: `hides the editing sidebar in readOnly mode`,
        testLine: 69
    },
    {
        statement: statements.stringsOverride,
        testFile: TEST_FILE,
        testName: `merges consumer strings over the English defaults`,
        testLine: 75
    },
    {
        statement: statements.noEditOnMount,
        testFile: TEST_FILE,
        testName: `does not emit edits on a no-op mount`,
        testLine: 88
    }
];

export const ImageEditorDocPage = () => {
    const t = useDocStrings();
    const doc = t.doc;
    const indexItems = React.useMemo(() => buildIndexItems(t), [t]);
    const behaviourEntries = React.useMemo(
        () => buildBehaviourEntries(doc.definedBehaviour.statements),
        [doc.definedBehaviour.statements]
    );
    const propRows = React.useMemo(
        () => buildPropRows(doc.apiReference.props),
        [doc.apiReference.props]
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
                        <ExampleCard example={imageEditorExampleById(`default`)} hideHeader />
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
                <div dir={`rtl`}>
                    <ExampleCard example={imageEditorExampleById(`default`)} hideHeader />
                </div>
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
                <PropTable heading={`<ImageEditor>`} rows={propRows} />
            </DocSection>
        </DocPage>
    );
};

export default ImageEditorDocPage;
