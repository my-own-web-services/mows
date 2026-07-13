# @my-own-web-services/e2e-utils

Shared Playwright e2e testing utilities for all MOWS frontend projects.
Provides automated quality gates that every project must integrate.

# What it does

- **Overflow detection** — DOM traversal finding elements where content
  overflows its container (`scrollWidth > clientWidth`), skipping
  intentional scroll containers (`overflow: auto/scroll`).
- **Accessibility** — WCAG 2.0 AA audit via `@axe-core/playwright`
  (color contrast, ARIA, keyboard traps, alt text, form labels).
- **Theme testing** — runs any check in both light and dark mode via
  Playwright's `emulateMedia({ colorScheme })`.
- **Viewport testing** — runs any check at standard breakpoints
  (320, 768, 1024, 1440, 2560px).
- **Formatting** — structured output + human-readable report formatters
  for error messages.

# Usage in consuming projects

```ts
import { fullCheckBothThemes } from "@my-own-web-services/e2e-utils";

const { light, dark } = await fullCheckBothThemes(page);
// light.accessibility, light.overflow, dark.accessibility, dark.overflow
```

See README.md for full API reference.

# Building

- `pnpm build` (runs `tsc`).
- Output goes to `dist/`.
- Consumed by other packages via `pnpm add -D @my-own-web-services/e2e-utils@link:../e2e-utils`
  or yalc.

# Architecture

- `src/overflow.ts` — `findOverflowingElements(page)` via `page.evaluate()`.
- `src/accessibility.ts` — `checkAccessibility(page)`, `checkContrastOnly(page)`
  wrapping `@axe-core/playwright`.
- `src/theme.ts` — `testBothThemes(page, fn)`, `fullCheckBothThemes(page)`.
- `src/viewports.ts` — `atAllViewports(page, fn)`, `STANDARD_VIEWPORTS`.
- `src/format.ts` — report formatters for error output.
- `src/index.ts` — barrel export.

# Peer dependency

Requires `@playwright/test >= 1.40.0`. The devDependency pins to the
same version as `@my-own-web-services/react-components` to avoid type
mismatches.
