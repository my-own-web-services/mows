import customFallback from "./CustomFallback";
import customFallbackSource from "./CustomFallback.tsx?raw";
import defaultModule from "./Default";
import defaultSource from "./Default.tsx?raw";
import type { RegisteredExample } from "../harness/types";

export const errorBoundaryExamples: ReadonlyArray<RegisteredExample> = [
    { id: `default`, source: defaultSource, ...defaultModule },
    { id: `customFallback`, source: customFallbackSource, ...customFallback }
];

export const errorBoundaryExampleById = (id: string): RegisteredExample => {
    const found = errorBoundaryExamples.find((example) => example.id === id);
    if (!found) throw new Error(`No errorBoundary example registered with id "${id}"`);
    return found;
};
