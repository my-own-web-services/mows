import defaultExample from "./Default";
import defaultExampleSource from "./Default.tsx?raw";
import type { RegisteredExample } from "../harness/types";

export const imageEditorExamples: ReadonlyArray<RegisteredExample> = [
    { id: `default`, source: defaultExampleSource, ...defaultExample },
];

export const imageEditorExampleById = (id: string): RegisteredExample => {
    const found = imageEditorExamples.find((example) => example.id === id);
    if (!found) throw new Error(`No imageEditor example registered with id "${id}"`);
    return found;
};
