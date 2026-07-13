import defaultModule from "./Default";
import defaultSource from "./Default.tsx?raw";

import type { RegisteredExample } from "../harness/types";

export const floorplanEditorExamples: ReadonlyArray<RegisteredExample> = [
    { id: `default`, source: defaultSource, ...defaultModule }
];

export const floorplanEditorExampleById = (id: string): RegisteredExample => {
    const found = floorplanEditorExamples.find((example) => example.id === id);
    if (!found) {
        throw new Error(`No floorplanEditor example registered with id "${id}"`);
    }
    return found;
};
