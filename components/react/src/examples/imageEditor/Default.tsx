import { useEffect, useState } from "react";
import { LuPencil } from "react-icons/lu";
import ImageEditor from "../../../lib/components/input/imageEditor/ImageEditor";
import type { ImageEdits } from "../../../lib/components/input/imageEditor/types";
import { Button } from "../../../lib/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../../lib/components/ui/dialog";
import { useExampleState } from "../harness/useExampleState";
import type { ExampleModule } from "../harness/types";
// A real FULL-RESOLUTION photograph (7952×5304, Sony A7R2 — CC BY-SA 4.0,
// © Paul Colin Hennig, a lighthouse on a headland near Alicante). Shot on a
// full-frame sensor so its smooth sky carries faint sensor-dust spots — ideal for
// the Spot / Heal + "Visualize spots" tools. Bundled locally so the canvas stays
// same-origin and untainted (export / getImageData).
import sampleUrl from "./sample-a7r2-lighthouse.jpg";

const Example = () => {
    const [open, setOpen] = useState(false);
    const [source, setSource] = useState<HTMLImageElement | null>(null);
    const [edits, setEdits] = useState<ImageEdits>({});

    useExampleState(edits);

    // Only decode the heavy full-res image once the editor is actually opened.
    useEffect(() => {
        if (!open || source) return;
        const img = new Image();
        img.src = sampleUrl;
        const done = () => setSource(img);
        img.decode().then(done).catch(done);
    }, [open, source]);

    return (
        <div className={`flex min-h-32 items-center justify-center`}>
            <Button onClick={() => setOpen(true)}>
                <LuPencil className={`size-4`} />
                Open editor
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent
                    className={`flex h-[92vh] w-[95vw] max-w-[95vw] flex-col gap-0 p-0 sm:max-w-[95vw]`}
                >
                    <DialogHeader className={`border-b px-4 py-2.5`}>
                        <DialogTitle className={`text-sm`}>Photo editor</DialogTitle>
                    </DialogHeader>
                    <div className={`min-h-0 flex-1`}>
                        {source && (
                            <ImageEditor
                                source={source}
                                edits={edits}
                                onEditsChange={setEdits}
                                className={`h-full w-full`}
                            />
                        )}
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.imageEditor.default,
    Example,
};

export default module;
