import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Integrity gate for the `destructive` design token.
 *
 * The `destructive` button/badge variants render `text-destructive-foreground`
 * on a `bg-destructive` fill (see `lib/components/ui/button.tsx` and
 * `badge.tsx`). WCAG 2.1 AA requires a contrast ratio of at least 4.5:1 for
 * that normal-size text. This test parses the real token values out of
 * `main.css` for every theme palette and asserts the pair clears 4.5:1 — both
 * at rest and on the opacity-tinted hover states (`bg-destructive/90` for the
 * button, `bg-destructive/80` for the badge), which shift the effective
 * background toward the surface colour.
 *
 * If a future edit lightens `--destructive` or drops `--destructive-foreground`
 * the axe contrast gate in the consuming apps would fail; this catches it in
 * the library's own unit suite instead.
 */

// --- colour math (self-contained: no colour library in the dep tree) --------

/** OKLCH (L 0..1, C, H in degrees) -> linear-light sRGB, then gamma-encoded. */
const oklchToSrgb = (L: number, C: number, H: number): [number, number, number] => {
    const h = (H * Math.PI) / 180;
    const a = C * Math.cos(h);
    const b = C * Math.sin(h);
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.291485548 * b;
    const l = l_ ** 3;
    const m = m_ ** 3;
    const s = s_ ** 3;
    const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
    const enc = (x: number): number => {
        const c = Math.min(1, Math.max(0, x));
        return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
    };
    return [enc(r), enc(g), enc(bb)];
};

const relLuminance = ([r, g, b]: [number, number, number]): number => {
    const lin = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

const contrastRatio = (
    x: [number, number, number],
    y: [number, number, number]
): number => {
    const a = relLuminance(x);
    const b = relLuminance(y);
    const hi = Math.max(a, b);
    const lo = Math.min(a, b);
    return (hi + 0.05) / (lo + 0.05);
};

/** Simulate a Tailwind `bg-destructive/<pct>` opacity tint composited over the
 * theme surface, matching `color-mix(in oklab, destructive <pct>%, transparent)`
 * layered on `surface`. */
const overSurface = (
    fill: [number, number, number],
    surface: [number, number, number],
    alpha: number
): [number, number, number] => [
    fill[0] * alpha + surface[0] * (1 - alpha),
    fill[1] * alpha + surface[1] * (1 - alpha),
    fill[2] * alpha + surface[2] * (1 - alpha)
];

// --- parse tokens straight out of main.css ----------------------------------

// Resolve the shipping `lib/main.css` by walking up to the repo root (the dir
// that holds both `lib` and `src`), mirroring `deadTailwindVars.test.ts`.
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

const css = readFileSync(join(REPO_ROOT, `lib`, `main.css`), `utf8`);

/** Grab the CSS custom-property block for a selector (`:root`, `.theme-dark`,
 * …) as a flat name->value map, so we read the token values that actually ship. */
const readPalette = (selector: string): Record<string, string> => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, `\\$&`);
    const block = new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`).exec(css);
    if (!block) throw new Error(`palette selector not found in main.css: ${selector}`);
    const map: Record<string, string> = {};
    for (const m of block[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
        map[m[1].trim()] = m[2].trim();
    }
    return map;
};

/** Parse `oklch(L C H)` (opaque only — the destructive tokens carry no alpha)
 * and return it as gamma-encoded sRGB, ready for the contrast math. */
const parseTokenToSrgb = (value: string): [number, number, number] => {
    const m = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/i.exec(value);
    if (!m) throw new Error(`expected an opaque oklch() value, got: ${value}`);
    return oklchToSrgb(Number(m[1]), Number(m[2]), Number(m[3]));
};

/** Every palette that defines the destructive token, plus its opaque surface
 * (background) colour used for the hover-tint composite. */
const PALETTES: { selector: string; surface: [number, number, number] }[] = [
    { selector: `:root`, surface: [1, 1, 1] },
    { selector: `.theme-dark`, surface: oklchToSrgb(0.14, 0, 0) },
    { selector: `.theme-glass-light`, surface: oklchToSrgb(0.94, 0, 0) },
    { selector: `.theme-glass-dark`, surface: oklchToSrgb(0.12, 0, 0) }
];

const AA_NORMAL = 4.5;

describe(`destructive token contrast (WCAG AA)`, () => {
    it.each(PALETTES)(`$selector defines both destructive tokens`, ({ selector }) => {
        const p = readPalette(selector);
        expect(p[`--destructive`], `${selector} --destructive`).toBeDefined();
        expect(
            p[`--destructive-foreground`],
            `${selector} --destructive-foreground`
        ).toBeDefined();
    });

    it.each(PALETTES)(
        `$selector: foreground on destructive clears 4.5:1 at rest and on hover tints`,
        ({ selector, surface }) => {
            const p = readPalette(selector);
            const bg = parseTokenToSrgb(p[`--destructive`]);
            const fg = parseTokenToSrgb(p[`--destructive-foreground`]);

            const atRest = contrastRatio(bg, fg);
            // button variant: hover:bg-destructive/90
            const buttonHover = contrastRatio(overSurface(bg, surface, 0.9), fg);
            // badge variant: hover:bg-destructive/80 (the more transparent tint)
            const badgeHover = contrastRatio(overSurface(bg, surface, 0.8), fg);

            expect(atRest, `${selector} at rest`).toBeGreaterThanOrEqual(AA_NORMAL);
            expect(buttonHover, `${selector} button hover /90`).toBeGreaterThanOrEqual(AA_NORMAL);
            expect(badgeHover, `${selector} badge hover /80`).toBeGreaterThanOrEqual(AA_NORMAL);
        }
    );
});
