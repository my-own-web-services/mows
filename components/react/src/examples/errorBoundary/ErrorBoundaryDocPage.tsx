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
import { errorBoundaryExampleById } from "./index";

const ANCHOR = {
    installation: `installation`,
    usage: `usage`,
    composition: `composition`,
    examples: `examples`,
    default: `examples-default`,
    customFallback: `examples-custom-fallback`,
    rtl: `rtl`,
    definedBehaviour: `defined-behaviour`,
    apiReference: `api-reference`
} as const;

const PACKAGE_INSTALL = `add @my-own-web-services/react-components`;

const USAGE_SNIPPET = `import { ErrorBoundary } from "@my-own-web-services/react-components";

// Wrap any risky subtree. On a caught error the boundary shows a fallback
// and fires a toast through the library's shared sonner channel.
<ErrorBoundary>
    <DataDrivenPanel />
</ErrorBoundary>`;

const COMPOSITION_SNIPPET = `// Pass a custom fallback and forward the error to your own telemetry.
// A boundary only catches errors from components BELOW it, so prefer
// several focused boundaries over a single top-level one.

<ErrorBoundary
    fallback={<MyPanelError />}
    onError={(error, info) => reportToTelemetry(error, info)}
>
    <ThirdPartyWidget />
</ErrorBoundary>`;

const PROPS: PropRow[] = [
    { name: `children`, type: `ReactNode`, default: `—`, description: `Required. The subtree the boundary protects.` },
    { name: `fallback`, type: `ReactNode`, default: `—`, description: `Custom UI to render once an error is caught. When omitted, a minimal accessible default ("Something went wrong" + a "Try again" button) is rendered.` },
    { name: `onError`, type: `(error: Error, info: ErrorInfo) => void`, default: `—`, description: `Invoked after an error is caught (alongside the automatic toast). Forward to your telemetry/reporting pipeline.` },
    { name: `className`, type: `string`, default: `—`, description: `Extra classes on the default fallback container.` }
];

const useDocStrings = () => {
    const mowsContext = React.useContext(MowsContext);
    if (!mowsContext) throw new Error(`<ErrorBoundaryDocPage> must be rendered inside <MowsProvider>`);
    return mowsContext.t.example.examples.errorBoundary;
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
                { id: ANCHOR.customFallback, label: doc.examples.customFallback.title }
            ]
        },
        { id: ANCHOR.usage, label: doc.usage.title },
        { id: ANCHOR.composition, label: doc.composition.title },
        { id: ANCHOR.rtl, label: doc.rtl.title },
        { id: ANCHOR.definedBehaviour, label: doc.definedBehaviour.title },
        { id: ANCHOR.apiReference, label: doc.apiReference.title }
    ];
};

const TEST_FILE = `lib/components/utils/errorBoundary/ErrorBoundary.test.tsx`;

const buildBehaviourEntries = (
    statements: Strings[`doc`][`definedBehaviour`][`statements`]
): BehaviourEntry[] => [
    { statement: statements.rendersChildren, testFile: TEST_FILE, testName: `renders children when nothing throws`, testLine: 76 },
    { statement: statements.defaultFallbackToast, testFile: TEST_FILE, testName: `renders the default fallback and fires a toast when a child throws`, testLine: 85 },
    { statement: statements.customFallback, testFile: TEST_FILE, testName: `renders a custom fallback when provided`, testLine: 98 },
    { statement: statements.callsOnError, testFile: TEST_FILE, testName: `calls onError with the error and component stack`, testLine: 108 },
    { statement: statements.recoversOnRetry, testFile: TEST_FILE, testName: `recovers via "Try again" once the child stops throwing`, testLine: 122 }
];

export const ErrorBoundaryDocPage = () => {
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
                        <ExampleCard example={errorBoundaryExampleById(`default`)} hideHeader />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.customFallback}
                        title={doc.examples.customFallback.title}
                        description={doc.examples.customFallback.description}
                    >
                        <ExampleCard example={errorBoundaryExampleById(`customFallback`)} hideHeader />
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
                <PropTable heading={`<ErrorBoundary>`} rows={PROPS} />
            </DocSection>
        </DocPage>
    );
};

export default ErrorBoundaryDocPage;
