# @my-own-web-services/e2e-utils

Shared Playwright e2e testing utilities for all MOWS frontend projects.
Provides automated quality gates that every project must integrate.

# What it does

- **Overflow detection** — DOM traversal finding elements where content
  overflows its container (`scrollWidth > clientWidth`), skipping
  intentional scroll containers (`overflow: auto/scroll`).
- **Page-level overflow** — the document must not scroll sideways and no
  visible element may stick out of the viewport unless a fitting ancestor
  clips it (`findPageOverflow`). Complements the per-element sweep.
- **Accessibility** — axe audit with tags wcag2a, wcag2aa, wcag21a, wcag21aa,
  best-practice via `@axe-core/playwright`; `checkContrast` runs only the
  `color-contrast` rule.
- **Theme testing** — runs any check in both light and dark mode via
  Playwright's `emulateMedia({ colorScheme })`.
- **Viewport testing** — runs any check at the standard widths
  (320, 390, 768, 1024, 1440, 1920, 2560px); `STANDARD_VIEWPORT_SPECS` adds
  height, dpr and touch, realised via `viewportProjects()` /
  `withViewportContext()` (device options only apply at context creation).
- **Formatting** — structured output + human-readable report formatters
  for error messages.

# Usage in consuming projects

```ts
import { fullCheckBothThemes } from "@my-own-web-services/e2e-utils";

const { light, dark } = await fullCheckBothThemes(page);
// light.accessibility, light.overflow, dark.accessibility, dark.overflow
```

See README.md for full API reference.

# Building and testing

- `pnpm build` (runs `tsc`).
- `pnpm test:docker` — build, typecheck and the Playwright self-tests in
  `tests/` inside the official Playwright image (reproducible). Every new
  check or behaviour gets a test there; fixtures use `page.setContent()`.
- Output goes to `dist/`.
- Consumed by other packages via `pnpm add -D @my-own-web-services/e2e-utils@link:../e2e-utils`
  or yalc.

# Architecture

- `src/overflow.ts` — `findOverflowingElements(page)` via `page.evaluate()`.
- `src/pageOverflow.ts` — `findPageOverflow(page)` via `page.evaluate()`.
- `src/accessibility.ts` — `checkAccessibility(page)`, `checkContrastOnly(page)`
  wrapping `@axe-core/playwright`.
- `src/theme.ts` — `testBothThemes(page, fn)`, `fullCheckBothThemes(page)`.
- `src/viewports.ts` — `atAllViewports(page, fn)`, `STANDARD_VIEWPORTS`,
  `STANDARD_VIEWPORT_SPECS`, `viewportProjects`, `withViewportContext`.
- `src/format.ts` — report formatters for error output.
- `src/index.ts` — barrel export.

# Peer dependency

Requires `@playwright/test >= 1.40.0`. The devDependency pins to the
same version as `@my-own-web-services/react-components` to avoid type
mismatches.
