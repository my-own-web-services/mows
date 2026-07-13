import * as React from "react";
import { LuMaximize2 } from "react-icons/lu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../../lib/components/ui/tabs";
import { Button } from "../../../lib/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../../lib/components/ui/dialog";
import CodeViewer from "../../../lib/components/code/codeViewer/CodeViewer";
import ExpandableCode from "../../../lib/components/code/expandableCode/ExpandableCode";
import { MowsContext } from "../../../lib/lib/mowsContext/MowsContext";
import { cleanExampleSource } from "./cleanExampleSource";
import { serializeState } from "./serializeState";
import { ExampleStateProvider } from "./useExampleState";
import { ExampleEnlargedProvider } from "./useExampleEnlarged";
import type { RegisteredExample } from "./types";

interface ExampleCardProps {
    readonly example: RegisteredExample;
    /**
     * DOM id placed on the outer container so anchor navigation (e.g.
     * the surrounding `<PageIndex>`) can scroll to this example. When
     * omitted no id is rendered.
     */
    readonly anchorId?: string;
    /**
     * Suppress the title + description block. Use when the surrounding
     * doc page already provides a section heading above the example;
     * rendering both would be redundant.
     */
    readonly hideHeader?: boolean;
}

const STATE_NOT_REPORTED = Symbol(`state-not-reported`);

export const ExampleCard = ({ example, anchorId, hideHeader }: ExampleCardProps) => {
    const mowsContext = React.useContext(MowsContext);
    if (!mowsContext) {
        throw new Error(`<ExampleCard> must be rendered inside <MowsProvider>`);
    }
    const t = mowsContext.t.example;
    const harness = t.examples._harness;
    const { title, description } = example.strings(t);

    const [state, setState] = React.useState<unknown>(STATE_NOT_REPORTED);
    const [enlarged, setEnlarged] = React.useState(false);

    const cleanedSource = React.useMemo(
        () => cleanExampleSource(example.source),
        [example.source]
    );

    const stateText =
        state === STATE_NOT_REPORTED ? harness.noStateReported : serializeState(state);

    const Example = example.Example;

    // The live example. Rendered in exactly ONE place at a time — inline in the card
    // OR inside the enlarge dialog — so a heavy component (e.g. the image editor) is
    // never mounted twice. The enlarged context lets it fill the larger area.
    const exampleNode = (
        <ExampleStateProvider onChange={setState}>
            <Example />
        </ExampleStateProvider>
    );

    // No outer Card — the preview region below already provides a bordered
    // boundary, and wrapping that in another Card produced a visible
    // card-in-card. The container is just a flex column.
    return (
        <div id={anchorId} className={`flex scroll-mt-20 flex-col gap-4`}>
            {!hideHeader && (
                <div className={`flex flex-col gap-1.5`}>
                    <h3 className={`text-lg leading-none font-semibold`}>{title}</h3>
                    <p className={`text-sm text-muted-foreground`}>{description}</p>
                </div>
            )}
            <div className={`overflow-hidden rounded-md border bg-card`}>
                <div className={`flex items-center justify-end border-b px-2 py-1`}>
                    <Button
                        variant={`ghost`}
                        size={`icon`}
                        className={`size-7`}
                        onClick={() => setEnlarged(true)}
                        aria-label={harness.enlarge}
                        title={harness.enlarge}
                    >
                        <LuMaximize2 className={`size-4`} />
                    </Button>
                </div>
                <div className={`p-6`}>
                    {enlarged ? (
                        <p className={`py-12 text-center text-sm text-muted-foreground`}>
                            {harness.enlargedNote}
                        </p>
                    ) : (
                        <ExampleEnlargedProvider value={false}>{exampleNode}</ExampleEnlargedProvider>
                    )}
                </div>
            </div>
            <Dialog open={enlarged} onOpenChange={setEnlarged}>
                <DialogContent
                    // The DialogTitle names the example; there is no separate
                    // descriptive paragraph, so opt out of aria-describedby
                    // explicitly to silence Radix's missing-description warning.
                    aria-describedby={undefined}
                    className={`flex h-[92vh] w-[95vw] max-w-[95vw] flex-col gap-0 p-0 sm:max-w-[95vw]`}
                >
                    <DialogHeader className={`border-b px-4 py-2.5`}>
                        <DialogTitle className={`text-sm`}>{title}</DialogTitle>
                    </DialogHeader>
                    <div className={`min-h-0 flex-1 overflow-auto p-4`}>
                        {enlarged && (
                            <ExampleEnlargedProvider value={true}>{exampleNode}</ExampleEnlargedProvider>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
            <Tabs defaultValue={`code`}>
                <TabsList>
                    <TabsTrigger value={`code`}>{harness.codeTab}</TabsTrigger>
                    <TabsTrigger value={`state`}>{harness.stateTab}</TabsTrigger>
                </TabsList>
                <TabsContent value={`code`} className={`mt-3`}>
                    <ExpandableCode>
                        <CodeViewer code={cleanedSource} language={`tsx`} fitContent />
                    </ExpandableCode>
                </TabsContent>
                <TabsContent value={`state`} className={`mt-3`}>
                    <ExpandableCode>
                        <CodeViewer
                            code={stateText}
                            language={state === STATE_NOT_REPORTED ? `text` : `json`}
                            fitContent
                        />
                    </ExpandableCode>
                </TabsContent>
            </Tabs>
        </div>
    );
};

export default ExampleCard;
