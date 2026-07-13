import defaultModule from "./Default";
import defaultSource from "./Default.tsx?raw";
import emptyModule from "./Empty";
import emptySource from "./Empty.tsx?raw";
import rtlModule from "./Rtl";
import rtlSource from "./Rtl.tsx?raw";
import type { RegisteredExample } from "../harness/types";

export const devToolsPanelExamples: ReadonlyArray<RegisteredExample> = [
    { id: `default`, source: defaultSource, ...defaultModule },
    { id: `empty`, source: emptySource, ...emptyModule },
    { id: `rtl`, source: rtlSource, ...rtlModule }
];

export const devToolsPanelExampleById = (id: string): RegisteredExample => {
    const found = devToolsPanelExamples.find((example) => example.id === id);
    if (!found) throw new Error(`No devToolsPanel example registered with id "${id}"`);
    return found;
};
