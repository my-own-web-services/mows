// FUTURE-7: structural-compliance check across every shipped locale.
//
// `BaseTranslation` is the contract every locale file must satisfy. The
// import statements below force TypeScript to type-check each locale's
// default export against `BaseTranslation` at test-compile time — if a
// new key is added to `BaseTranslation` and forgotten in either locale,
// this file fails to compile and `pnpm test` surfaces the regression
// before runtime fallback gaps appear in the UI.
//
// The compile-time check catches STRUCTURAL drift on statically-typed
// keys, but three gaps escape it and are covered by the runtime
// assertions below:
//   1. `actions` is an open index-signature map, so a `CoreActionId`
//      translated in one locale but forgotten in another compiles
//      cleanly and only falls back at runtime. Deep key-set equality
//      catches it.
//   2. Empty or whitespace-only values type-check as `string`. A
//      non-empty assertion catches copy-paste holes.
//   3. Placeholder-token drift (`{count}` vs `{anzahl}`) type-checks but
//      renders the raw token to the user. Per-key token-set equality
//      catches it.

import { describe, expect, it } from "vitest";
import type { BaseTranslation } from "../languages";
import enUsDefault from "./en-US/default";
import deDefault from "./de/default";

// Compile-time type assertions: each import is widened to `BaseTranslation`
// to force structural compatibility.
const enUs: BaseTranslation = enUsDefault;
const de: BaseTranslation = deDefault;

/** Flatten a translation tree into `path -> string value` leaf entries.
 * Nested objects recurse; any non-string / non-object leaf is ignored
 * (the translation trees are pure string data). */
const collectLeaves = (
    node: unknown,
    prefix: string,
    out: Map<string, string>
): void => {
    if (typeof node === `string`) {
        out.set(prefix, node);
        return;
    }
    if (node && typeof node === `object`) {
        for (const [key, value] of Object.entries(node)) {
            collectLeaves(value, prefix ? `${prefix}.${key}` : key, out);
        }
    }
};

/** Extract the set of `{token}` placeholders in a string. */
const tokenSet = (value: string): Set<string> => {
    const tokens = new Set<string>();
    for (const match of value.matchAll(/\{(\w+)\}/g)) {
        tokens.add(match[1]);
    }
    return tokens;
};

const enLeaves = new Map<string, string>();
const deLeaves = new Map<string, string>();
collectLeaves(enUs, ``, enLeaves);
collectLeaves(de, ``, deLeaves);

describe(`locale files satisfy BaseTranslation`, () => {
    it(`en-US/default exports a non-empty translation tree`, () => {
        expect(Object.keys(enUs).length).toBeGreaterThan(0);
    });

    it(`de/default exports a non-empty translation tree`, () => {
        expect(Object.keys(de).length).toBeGreaterThan(0);
    });

    it(`both locales expose the exact same set of leaf keys`, () => {
        const enKeys = [...enLeaves.keys()].sort();
        const deKeys = [...deLeaves.keys()].sort();
        const missingInDe = enKeys.filter((k) => !deLeaves.has(k));
        const missingInEn = deKeys.filter((k) => !enLeaves.has(k));
        expect(
            missingInDe,
            `keys present in en-US but missing in de: ${missingInDe.join(`, `)}`
        ).toEqual([]);
        expect(
            missingInEn,
            `keys present in de but missing in en-US: ${missingInEn.join(`, `)}`
        ).toEqual([]);
    });

    it(`has no empty or whitespace-only values in either locale`, () => {
        const emptyEn = [...enLeaves.entries()]
            .filter(([, value]) => value.trim().length === 0)
            .map(([path]) => path);
        const emptyDe = [...deLeaves.entries()]
            .filter(([, value]) => value.trim().length === 0)
            .map(([path]) => path);
        expect(emptyEn, `empty en-US values at: ${emptyEn.join(`, `)}`).toEqual([]);
        expect(emptyDe, `empty de values at: ${emptyDe.join(`, `)}`).toEqual([]);
    });

    it(`has identical placeholder-token sets per key across locales`, () => {
        const drift: string[] = [];
        for (const [path, enValue] of enLeaves) {
            const deValue = deLeaves.get(path);
            if (deValue === undefined) continue; // reported by the key-set test
            const enTokens = [...tokenSet(enValue)].sort();
            const deTokens = [...tokenSet(deValue)].sort();
            if (enTokens.join(`,`) !== deTokens.join(`,`)) {
                drift.push(`${path}: en{${enTokens.join(`,`)}} vs de{${deTokens.join(`,`)}}`);
            }
        }
        expect(drift, `placeholder-token drift:\n${drift.join(`\n`)}`).toEqual([]);
    });
});
