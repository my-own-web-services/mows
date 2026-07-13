import { useState } from "react";

import FloorplanEditor from "../../../lib/components/editor/floorplanEditor/FloorplanEditor";
import {
    createDocument,
    createLevel,
    newId
} from "../../../lib/components/editor/floorplanEditor/document";
import type {
    FloorplanDocument,
    FloorplanElement
} from "../../../lib/components/editor/floorplanEditor/types";
import type { ExampleModule } from "../harness/types";

/** A controlled floor-plan document: one ground-floor storey with a closed
 *  10 × 7 m wall shell, a door on the first segment, a window on the second,
 *  and a named dining zone. Doors and windows anchor to their wall by
 *  `{ wallId, segment, offset }`, so the wall id is minted first and shared. */
const buildDocument = (): FloorplanDocument => {
    const wallId = newId();
    const elements: FloorplanElement[] = [
        {
            id: newId(),
            kind: `zone`,
            zOrder: 0,
            label: `Dining`,
            color: `var(--chart-2)`,
            points: [
                [2.4, 2.4],
                [11.6, 2.4],
                [11.6, 8.6],
                [2.4, 8.6]
            ]
        },
        {
            id: wallId,
            kind: `wall`,
            zOrder: 1,
            points: [
                [2, 2],
                [12, 2],
                [12, 9],
                [2, 9]
            ],
            closed: true,
            thickness: 0.24,
            height: 2.7,
            baseHeight: 0
        },
        {
            id: newId(),
            kind: `door`,
            zOrder: 2,
            wall: { wallId, segment: 0, offset: 2 },
            width: 0.9,
            height: 2.1,
            hinge: `start`,
            swingSide: `left`
        },
        {
            id: newId(),
            kind: `window`,
            zOrder: 3,
            wall: { wallId, segment: 1, offset: 3.5 },
            width: 1.2,
            sillHeight: 0.9,
            height: 1.2
        }
    ];
    return createDocument([
        createLevel({ name: `Ground floor`, ordinal: 0, elevation: 0, elements })
    ]);
};

const Example = () => {
    const [doc, setDoc] = useState<FloorplanDocument>(buildDocument);

    return (
        <div className={`w-full p-4`}>
            <FloorplanEditor
                value={doc}
                onChange={(next) => setDoc(next)}
                className={`h-[32rem]`}
            />
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.floorplanEditor.default,
    Example
};

export default module;
