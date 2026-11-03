import { createHash } from "node:crypto";
import type { Plugin } from "vite";

// In library mode Vite inlines EVERY asset referenced from CSS as a data:
// URI — `build.assetsInlineLimit` is documented to be ignored when
// `build.lib` is set. For fonts that collides with strict consumer CSPs:
// `font-src 'self'` (no `data:`) blocks the font entirely. Today the only
// such asset is Monaco's `codicon` icon TTF (editor-internal glyphs, not
// replaceable by react-icons), which vite inlines into
// `assets/shikiBridge.css`.
//
// This hook undoes the inlining after the fact: it decodes each data: font
// found in an emitted CSS asset, re-emits the bytes as a real file next to
// the CSS, and rewrites the url() to a relative reference. Downstream
// bundlers (Astro/Vite in consumers) resolve that relative url like any
// other CSS asset — hashing and copying the font into their own output —
// so the font is served same-origin and passes `font-src 'self'`.

const DATA_FONT_URL =
    /url\((["']?)data:(font\/(?:ttf|otf|woff2?)|application\/(?:x-font-ttf|font-woff2?|font-sfnt|octet-stream));base64,([A-Za-z0-9+/=]+)\1\)/g;

const EXT_BY_MIME: Record<string, string> = {
    "font/ttf": `ttf`,
    "font/otf": `otf`,
    "font/woff": `woff`,
    "font/woff2": `woff2`,
    "application/x-font-ttf": `ttf`,
    "application/font-woff": `woff`,
    "application/font-woff2": `woff2`,
    "application/font-sfnt": `ttf`,
    // Only ever hit via a url() that this regex already classified as a
    // font by its surrounding @font-face src — keep the bytes, guess ttf.
    "application/octet-stream": `ttf`
};

export const extractCssDataFonts = (): Plugin => {
    return {
        name: `mows:extract-css-data-fonts`,
        apply: `build`,
        // After vite:css-post has emitted the CSS assets into the bundle.
        enforce: `post`,
        generateBundle(_options, bundle) {
            for (const output of Object.values(bundle)) {
                if (output.type !== `asset` || !output.fileName.endsWith(`.css`)) {
                    continue;
                }
                const css =
                    typeof output.source === `string`
                        ? output.source
                        : Buffer.from(output.source).toString(`utf8`);
                let changed = false;
                const rewritten = css.replace(
                    DATA_FONT_URL,
                    (_match, _quote: string, mime: string, base64: string) => {
                        const bytes = Buffer.from(base64, `base64`);
                        const hash = createHash(`sha256`)
                            .update(bytes)
                            .digest(`hex`)
                            .slice(0, 8);
                        const ext = EXT_BY_MIME[mime];
                        const fileName = `assets/font-${hash}.${ext}`;
                        if (!(fileName in bundle)) {
                            this.emitFile({ type: `asset`, fileName, source: bytes });
                        }
                        changed = true;
                        // CSS assets and the font both live under `assets/`
                        // (rollupOptions.output.assetFileNames), so the
                        // sibling reference stays valid inside `dist/`.
                        return `url(./font-${hash}.${ext})`;
                    }
                );
                if (changed) {
                    output.source = rewritten;
                }
            }
        }
    };
};
