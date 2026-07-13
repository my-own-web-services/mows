// Grep-gate against the Tailwind v3 arbitrary-value CSS-variable shorthand
// `foo-[--bar]`, which silently STOPS compiling under Tailwind v4: the built
// CSS emits `foo:--bar` (no `var()`), which is invalid and dropped by every
// browser. Concretely this dead pattern once cost `<SelectContent>` its
// `max-height` (long option lists overflowed the viewport). The correct v4
// syntax is the parenthesis form `foo-(--bar)` (or the explicit
// `foo-[var(--bar)]`).
//
// The leading `-` before `[` is what makes this the broken *utility-value*
// shorthand — a var-*declaration* class (`[--foo:10px]`) has no leading dash
// and is intentionally not matched.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = (() => {
    let dir = new URL(`.`, import.meta.url).pathname;
    while (dir !== `/` && dir.length > 1) {
        if (existsSync(join(dir, `lib`)) && existsSync(join(dir, `src`))) return dir;
        const parent = join(dir, `..`);
        if (parent === dir) break;
        dir = parent;
    }
    return process.cwd();
})();

const walk = (root: string): string[] => {
    const out: string[] = [];
    const stack: string[] = [root];
    while (stack.length > 0) {
        const dir = stack.pop()!;
        for (const name of readdirSync(dir)) {
            if (name === `node_modules` || name === `dist`) continue;
            const full = join(dir, name);
            const stats = statSync(full);
            if (stats.isDirectory()) {
                stack.push(full);
            } else if (
                (name.endsWith(`.ts`) || name.endsWith(`.tsx`)) &&
                !name.endsWith(`.test.ts`) &&
                !name.endsWith(`.test.tsx`)
            ) {
                out.push(full);
            }
        }
    }
    return out;
};

const DEAD_VAR_RE = /-\[--/;

describe(`Tailwind v4 CSS-variable class syntax`, () => {
    const sourceFiles = [join(REPO_ROOT, `lib`), join(REPO_ROOT, `src`)].flatMap(walk);

    it(`finds source files to scan (sanity check)`, () => {
        expect(sourceFiles.length).toBeGreaterThan(0);
    });

    for (const file of sourceFiles) {
        const rel = file.replace(`${REPO_ROOT}/`, ``);
        it(`${rel} uses no dead v3 \`-[--var]\` shorthand`, () => {
            const lines = readFileSync(file, `utf8`).split(`\n`);
            const offenders = lines
                .map((line, idx) => ({ line, no: idx + 1 }))
                .filter(({ line }) => DEAD_VAR_RE.test(line))
                .map(({ line, no }) => `${rel}:${no}: ${line.trim()}`);
            expect(
                offenders,
                `Dead Tailwind v3 var shorthand (use \`-(--var)\`):\n${offenders.join(`\n`)}`
            ).toHaveLength(0);
        });
    }
});
