import tailwindcssPostcss from "@tailwindcss/postcss";
import tailwindcssVite from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { glob } from "glob";
import { extname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import path from "path";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig, UserConfig } from "vite";
import dts from "vite-plugin-dts";
import { libInjectCss } from "vite-plugin-lib-inject-css";
import { extractCssDataFonts } from "./vite-plugins/extractCssDataFonts";
import { fileIconsVirtual } from "./vite-plugins/fileIconsVirtual";

const libraryConfig: UserConfig = {
    // `base: './'` makes every URL Vite emits (including the Monaco
    // worker URLs produced by `new Worker(new URL(..., import.meta.url))`
    // inside `monaco-editor/esm/vs/language/*/*Mode.js`) relative to the
    // importing chunk. Without this, the default `/` base produces
    // absolute paths like `"/assets/html.worker-XXX.js"` which a
    // consumer's Vite build resolves against the consumer's project
    // root (looking under `public/assets/`), where the worker file
    // doesn't exist — breaking `vite build` in every downstream app
    // that transitively imports CodeViewer / Monaco. Relative URLs
    // resolve against `dist/`, where the worker chunks actually live.
    base: `./`,
    plugins: [
        fileIconsVirtual(),
        react(),
        libInjectCss(),
        // Undo lib-mode's forced inlining of CSS-referenced fonts (Monaco's
        // codicon TTF) so strict consumer CSPs (`font-src 'self'`) keep
        // working. See vite-plugins/extractCssDataFonts.ts.
        extractCssDataFonts(),
        tailwindcssVite(),
        dts({
            // `rollupTypes` is temporarily disabled because api-extractor
            // dereferences source-map paths from prior build artefacts and
            // crashes when the underlying files have since moved. Per-file
            // d.ts emit avoids that lookup entirely. Re-enable once the
            // dangling sourcemap refs are cleaned up.
            rollupTypes: false,
            tsconfigPath: resolve(__dirname, `tsconfig.lib.json`),
            compilerOptions: { noEmitOnError: false }
        }),
        visualizer({
            // `emitFile: false` writes the bundle-analysis report to the
            // project root (`stats.html`, gitignored) instead of emitting it
            // as a rollup asset into `dist/`. Keeping it out of `dist/` is
            // what prevents the 2.6MB report from being published in the npm
            // tarball via `files: ["dist"]`. The `!dist/stats.html` negative
            // pattern in package.json is a belt-and-suspenders guard for the
            // same thing.
            emitFile: false,
            filename: `stats.html`
        })
    ],
    css: {
        postcss: {
            plugins: [tailwindcssPostcss]
        }
    },
    build: {
        lib: {
            entry: Object.fromEntries(
                glob
                    .sync(`lib/**/*.{ts,tsx}`, {
                        // Exclude type-declarations, tests, and any
                        // colocated docs / fixtures that get added under
                        // `lib/` in the future. Anything bundled into
                        // `dist/` becomes part of the published surface.
                        ignore: [
                            `lib/**/*.d.ts`,
                            `lib/**/*.test.{ts,tsx}`,
                            `lib/**/*.md`,
                            `lib/**/__fixtures__/**`,
                            `lib/**/fixtures/**`,
                            // Web workers are bundled as worker chunks via their
                            // `?worker` import (e.g. the edit-engine wasm worker),
                            // never as public library entries.
                            `lib/**/*.worker.{ts,tsx}`
                        ]
                    })
                    .map((file) => [
                        relative(`lib`, file.slice(0, file.length - extname(file).length)),
                        fileURLToPath(new URL(file, import.meta.url))
                    ])
            ),
            formats: [`es`]
        },
        rollupOptions: {
            external: [`react`, `react-dom`, `react/jsx-runtime`, `tailwindcss`],
            output: {
                assetFileNames: `assets/[name][extname]`,
                entryFileNames: `[name].js`,
                preserveModules: false
            }
        },
        // `"hidden"` still writes the .map files into dist/ (useful for local
        // bundle debugging) but omits the `//# sourceMappingURL=` comment from
        // the emitted .js. Combined with the `!dist/**/*.map` negative pattern
        // in package.json (which keeps the ~84MB of maps — mostly Monaco
        // worker maps — out of the published tarball), consumers get a lean
        // package and no "missing source map" warnings from dangling map refs.
        sourcemap: `hidden`,
        emptyOutDir: true,
        copyPublicDir: false
    },
    resolve: {
        alias: {
            "@": path.resolve(__dirname, `./lib`)
        }
    },
    // Port comes from the central port registry (`port-registry get`, repo
    // block 20090-20099, service components/react). strictPort fails loudly
    // instead of silently hopping to a colliding port.
    server: {
        port: 20094,
        strictPort: true
    }
};

// Docs site (the in-app component showcase served on :20094 during dev) is
// shipped as a static SPA — index.html as the entry, react app mounted into
// #root. `SITE_BASE` controls the public path so the same artefact can be
// deployed under `/`, `/mows/` (default project page), or a custom domain
// without rebuilding the lib.
const siteBase = process.env.SITE_BASE ?? `/`;
const siteConfig: UserConfig = {
    base: siteBase,
    plugins: [fileIconsVirtual(), react(), tailwindcssVite()],
    css: {
        postcss: {
            plugins: [tailwindcssPostcss]
        }
    },
    build: {
        outDir: `dist-site`,
        emptyOutDir: true,
        sourcemap: true
    },
    resolve: {
        alias: {
            "@": path.resolve(__dirname, `./lib`)
        }
    },
    // Same registry port as the dev server (see libraryConfig.server).
    preview: {
        port: 20094,
        strictPort: true
    }
};

let config: UserConfig = {};

switch (process.env.TARGET) {
    case `lib`: {
        config = libraryConfig;
        break;
    }
    case `site`: {
        config = siteConfig;
        break;
    }
    default: {
        config = libraryConfig;
        break;
    }
}

export default defineConfig(config);
