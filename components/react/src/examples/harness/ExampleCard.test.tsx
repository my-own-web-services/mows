import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { MowsContext, type MowsContextType } from "../../../lib/lib/mowsContext/MowsContext";

// The real CodeViewer lazily loads Monaco, which never resolves in jsdom.
// Stub it with a plain <pre> so the rendered text is queryable.
vi.mock(`../../../lib/components/code/codeViewer/CodeViewer`, () => ({
    default: ({ code }: { code: string }) => <pre data-testid={`code`}>{code}</pre>
}));

import { ExampleCard } from "./ExampleCard";
import { useExampleState } from "./useExampleState";
import type { RegisteredExample } from "./types";

// Minimal context value — ExampleCard only reads `t.example.examples`, so a
// hand-rolled stub keeps the test focused on harness behaviour without
// having to spin up the full MowsProvider (OIDC, theme, hotkeys, …).
const stubContext = (): MowsContextType =>
    ({
        t: {
            ui: { close: `Close` },
            example: {
                examples: {
                    _harness: {
                        codeTab: `Code`,
                        stateTab: `State`,
                        noStateReported: `no state reported`,
                        enlarge: `Enlarge`,
                        enlargedNote: `Shown in the enlarged view.`
                    },
                    fixture: {
                        title: `Title from translations`,
                        description: `Description from translations`
                    }
                }
            }
        }
    }) as unknown as MowsContextType;

const StatefulExample = () => {
    const [iterationCount, setIterationCount] = useState(0);
    useExampleState({ n: iterationCount });
    return (
        <button
            type={`button`}
            onClick={() => setIterationCount((current) => current + 1)}
        >
            tick {iterationCount}
        </button>
    );
};

const NoStateExample = () => <span>static</span>;

const wrap = (Example: RegisteredExample[`Example`]): RegisteredExample => ({
    id: `fixture`,
    source: `const x = 1;\n`,
    strings: (t) => (t as unknown as { examples: { fixture: { title: string; description: string } } }).examples.fixture,
    Example
});

const renderCard = (example: RegisteredExample) =>
    render(
        <MowsContext.Provider value={stubContext()}>
            <ExampleCard example={example} />
        </MowsContext.Provider>
    );

describe(`ExampleCard`, () => {
    it(`renders the resolved title and description`, () => {
        renderCard(wrap(NoStateExample));
        expect(screen.getByText(`Title from translations`)).toBeInTheDocument();
        expect(screen.getByText(`Description from translations`)).toBeInTheDocument();
    });

    it(`renders the example preview`, () => {
        renderCard(wrap(NoStateExample));
        expect(screen.getByText(`static`)).toBeInTheDocument();
    });

    it(`shows the no-state-reported placeholder when the example does not call useExampleState`, async () => {
        const user = userEvent.setup();
        renderCard(wrap(NoStateExample));
        await user.click(screen.getByRole(`tab`, { name: `State` }));
        expect(await screen.findByText(/no state reported/i)).toBeInTheDocument();
    });

    it(`opens the enlarge dialog without emitting a Radix missing-description warning`, async () => {
        const user = userEvent.setup();
        const warnSpy = vi.spyOn(console, `warn`).mockImplementation(() => undefined);
        const errorSpy = vi.spyOn(console, `error`).mockImplementation(() => undefined);

        renderCard(wrap(NoStateExample));
        await user.click(screen.getByRole(`button`, { name: `Enlarge` }));

        // The enlarged example renders inside a labelled dialog…
        expect(await screen.findByRole(`dialog`)).toBeInTheDocument();
        // …and the in-card preview shows the enlarged-note placeholder.
        expect(screen.getByText(`Shown in the enlarged view.`)).toBeInTheDocument();

        // aria-describedby={undefined} suppresses Radix's Description warning.
        const combined = [...warnSpy.mock.calls, ...errorSpy.mock.calls]
            .flat()
            .map(String)
            .join(` `);
        expect(combined).not.toMatch(/DialogContent.*aria-describedby|Missing.*Description/i);

        warnSpy.mockRestore();
        errorSpy.mockRestore();
    });

    it(`reflects the example's reported state and updates after interaction`, async () => {
        const user = userEvent.setup();
        renderCard(wrap(StatefulExample));

        // The State tab content is the JSON; switch to it.
        await user.click(screen.getByRole(`tab`, { name: `State` }));
        // Initial state: { n: 0 }
        expect(await screen.findByText(/"n":\s*0/)).toBeInTheDocument();

        // Click the preview button to bump the state.
        await user.click(screen.getByRole(`button`, { name: /tick 0/ }));

        expect(await screen.findByText(/"n":\s*1/)).toBeInTheDocument();
    });
});
