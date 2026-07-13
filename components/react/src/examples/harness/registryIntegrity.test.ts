import { describe, expect, it } from "vitest";
import { cleanExampleSource } from "./cleanExampleSource";
import type { RegisteredExample } from "./types";

// Cross-registry guarantee: the source shown in the "Code" tab is the
// exact source that runs to produce the preview. Both come from the same
// `.tsx` file — the executable export is imported normally and the raw
// text via Vite's `?raw` suffix — but `cleanExampleSource` strips harness-
// only lines before display. This suite walks every registered example
// and pins the structural invariants of that cleaned output, so it can't
// silently drift away from the runtime component.

// Auto-discovery instead of a hand-maintained import list: every example
// component lives in `src/examples/<component>/index.ts` and exports a
// `<component>Examples` array of `RegisteredExample`. Globbing eagerly
// over the sibling directories means a newly added component is covered
// by this gate the moment its `index.ts` exists — it can never silently
// bypass the "code shown == code that runs" invariant (the previous
// hand-maintained array had drifted 10 components behind reality).
const REGISTRY_MODULES = import.meta.glob<Record<string, unknown>>(`../*/index.ts`, {
    eager: true
});

const isRegisteredExampleArray = (value: unknown): value is ReadonlyArray<RegisteredExample> =>
    Array.isArray(value) &&
    value.every(
        (entry) =>
            typeof entry === `object` &&
            entry !== null &&
            `id` in entry &&
            `source` in entry &&
            `Example` in entry
    );

// `../<component>/index.ts` → `<component>`. The glob also matches the
// harness's own `./index.ts` (Vite resolves `../*/` against the current
// dir too); that normalises to `.` and is filtered out as non-plumbing.
const dirNameOf = (path: string): string =>
    path.replace(/^\.\.\//, ``).replace(/^\.\//, ``).replace(/\/index\.ts$/, ``);

// Directories that are plumbing, not example registries, and legitimately
// carry no `<name>Examples` export.
const NON_REGISTRY_DIRS = new Set([`harness`, `.`, `index.ts`]);

const ALL_REGISTRIES: ReadonlyArray<{
    name: string;
    examples: ReadonlyArray<RegisteredExample>;
}> = Object.entries(REGISTRY_MODULES)
    .map(([path, module]) => {
        const name = dirNameOf(path);
        // The exported array is conventionally named `<name>Examples`; fall
        // back to any export that structurally matches so a rename can't
        // silently drop coverage.
        const examples =
            (module[`${name}Examples`] as unknown) ??
            Object.values(module).find(isRegisteredExampleArray);
        return { name, examples };
    })
    .filter(
        (entry): entry is { name: string; examples: ReadonlyArray<RegisteredExample> } =>
            isRegisteredExampleArray(entry.examples)
    )
    .sort((a, b) => a.name.localeCompare(b.name));

describe(`registry integrity — every example directory is discovered`, () => {
    it(`discovers a non-trivial number of example registries`, () => {
        // Guards against the glob silently resolving to nothing (e.g. a
        // build-tool change) — which would make the whole suite a no-op.
        expect(ALL_REGISTRIES.length).toBeGreaterThan(60);
    });

    it(`every sibling example directory exports a discoverable registry`, () => {
        const discovered = new Set(ALL_REGISTRIES.map((r) => r.name));
        const missing = Object.keys(REGISTRY_MODULES)
            .map(dirNameOf)
            .filter((name) => !NON_REGISTRY_DIRS.has(name))
            .filter((name) => !discovered.has(name));
        expect(missing, `example directories without a discoverable registry: ${missing.join(`, `)}`).toEqual([]);
    });
});

describe(`registry integrity — code shown == code that runs`, () => {
    for (const { name, examples } of ALL_REGISTRIES) {
        describe(name, () => {
            for (const example of examples) {
                describe(`${name}/${example.id}`, () => {
                    const cleaned = cleanExampleSource(example.source);

                    it(`raw source is non-empty (Vite ?raw import resolved)`, () => {
                        expect(example.source.length).toBeGreaterThan(0);
                    });

                    it(`cleaned source contains the Example declaration that renders the preview`, () => {
                        expect(cleaned).toMatch(/(?:const|function)\s+Example\b/);
                    });

                    it(`cleaned source strips harness scaffolding`, () => {
                        // Harness imports must not appear in what the reader copies.
                        expect(cleaned).not.toMatch(/from\s+["']\.\.\/harness\//);
                        // The ExampleModule trailer must be gone.
                        expect(cleaned).not.toMatch(/const\s+module\s*:\s*ExampleModule\b/);
                        // Standalone useExampleState() calls must be gone.
                        expect(cleaned).not.toMatch(/^\s*useExampleState\s*\(/m);
                    });

                    it(`cleaned source is non-empty after stripping`, () => {
                        expect(cleaned.trim().length).toBeGreaterThan(0);
                    });
                });
            }
        });
    }
});
