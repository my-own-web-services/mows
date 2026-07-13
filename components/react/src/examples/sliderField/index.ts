import defaultModule from "./Default";
import defaultSource from "./Default.tsx?raw";
import scrub from "./Scrub";
import scrubSource from "./Scrub.tsx?raw";
import type { RegisteredExample } from "../harness/types";

export const sliderFieldExamples: ReadonlyArray<RegisteredExample> = [
    { id: `default`, source: defaultSource, ...defaultModule },
    { id: `scrub`, source: scrubSource, ...scrub }
];

export const sliderFieldExampleById = (id: string): RegisteredExample => {
    const found = sliderFieldExamples.find((example) => example.id === id);
    if (!found) throw new Error(`No sliderField example registered with id "${id}"`);
    return found;
};
