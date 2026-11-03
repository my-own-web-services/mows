import defaultModule from "./Default";
import defaultSource from "./Default.tsx?raw";
import clearable from "./Clearable";
import clearableSource from "./Clearable.tsx?raw";
import type { RegisteredExample } from "../harness/types";

export const datePickerExamples: ReadonlyArray<RegisteredExample> = [
    { id: `default`, source: defaultSource, ...defaultModule },
    { id: `clearable`, source: clearableSource, ...clearable }
];

export const datePickerExampleById = (id: string): RegisteredExample => {
    const found = datePickerExamples.find((example) => example.id === id);
    if (!found) throw new Error(`No datePicker example registered with id "${id}"`);
    return found;
};
