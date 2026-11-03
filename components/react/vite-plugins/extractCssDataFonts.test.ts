import { describe, expect, it, vi } from "vitest";

import { extractCssDataFonts } from "./extractCssDataFonts";

// Minimal stand-in for rollup's OutputBundle: one emitted CSS asset carrying
// an inlined data: font (the lib-mode behaviour this plugin exists to undo)
// plus a JS chunk that must stay untouched.
const FONT_BYTES = Buffer.from(`\x00\x01\x00\x00fake-ttf-bytes`, `binary`);
const FONT_B64 = FONT_BYTES.toString(`base64`);

const runGenerateBundle = (bundle: Record<string, unknown>) => {
    const emitted: Array<{ fileName: string; source: Buffer }> = [];
    const plugin = extractCssDataFonts();
    const generateBundle = plugin.generateBundle as unknown as (
        this: { emitFile: (f: { type: string; fileName: string; source: Buffer }) => void },
        options: unknown,
        bundle: Record<string, unknown>
    ) => void;
    generateBundle.call(
        {
            emitFile: vi.fn((f: { type: string; fileName: string; source: Buffer }) => {
                emitted.push({ fileName: f.fileName, source: f.source });
            })
        },
        {},
        bundle
    );
    return emitted;
};

describe(`extractCssDataFonts`, () => {
    it(`re-emits a data: font as a real asset file and rewrites the url()`, () => {
        const css = `@font-face{font-family:codicon;font-display:block;src:url(data:font/ttf;base64,${FONT_B64}) format("truetype")}.x{color:red}`;
        const bundle: Record<string, unknown> = {
            "assets/shikiBridge.css": {
                type: `asset`,
                fileName: `assets/shikiBridge.css`,
                source: css
            },
            "shikiBridge-abc.js": {
                type: `chunk`,
                fileName: `shikiBridge-abc.js`,
                code: `console.log("data:font/ttf;base64,${FONT_B64}")`
            }
        };

        const emitted = runGenerateBundle(bundle);

        expect(emitted).toHaveLength(1);
        expect(emitted[0].fileName).toMatch(/^assets\/font-[0-9a-f]{8}\.ttf$/);
        expect(Buffer.compare(emitted[0].source, FONT_BYTES)).toBe(0);

        const rewritten = (bundle[`assets/shikiBridge.css`] as { source: string }).source;
        expect(rewritten).not.toContain(`data:font`);
        // Sibling reference: CSS and font both live under assets/.
        expect(rewritten).toContain(`src:url(./font-`);
        // Surrounding declarations survive byte-identically.
        expect(rewritten).toContain(`format("truetype")}.x{color:red}`);

        // JS chunks are none of this plugin's business.
        const chunk = bundle[`shikiBridge-abc.js`] as { code: string };
        expect(chunk.code).toContain(`data:font/ttf`);
    });

    it(`leaves CSS without data: fonts untouched and emits nothing`, () => {
        const css = `.a{background:url(data:image/svg+xml,%3Csvg%3E)}`;
        const bundle: Record<string, unknown> = {
            "assets/main.css": { type: `asset`, fileName: `assets/main.css`, source: css }
        };

        const emitted = runGenerateBundle(bundle);

        expect(emitted).toHaveLength(0);
        expect((bundle[`assets/main.css`] as { source: string }).source).toBe(css);
    });

    it(`dedupes identical fonts referenced from several CSS assets`, () => {
        const face = `@font-face{src:url(data:font/woff2;base64,${FONT_B64})}`;
        const bundle: Record<string, unknown> = {
            "assets/a.css": { type: `asset`, fileName: `assets/a.css`, source: face },
            "assets/b.css": { type: `asset`, fileName: `assets/b.css`, source: face }
        };

        const emitted = runGenerateBundle(bundle);

        // Second occurrence sees the file already in the (mutated) bundle —
        // via emitFile the real rollup adds it; our mock does not, so both
        // emits land here. What MUST hold: same fileName, so rollup dedupes.
        expect(emitted.length).toBeGreaterThanOrEqual(1);
        expect(new Set(emitted.map((e) => e.fileName)).size).toBe(1);
        expect(emitted[0].fileName).toMatch(/\.woff2$/);
    });
});
