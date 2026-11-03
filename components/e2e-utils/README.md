# @my-own-web-services/e2e-utils

Reusable Playwright e2e testing utilities for automated quality gates across all MOWS frontend projects.

## Installation

```bash
pnpm add -D @my-own-web-services/e2e-utils
```

Requires `@playwright/test` as a peer dependency.

## Features

### Overflow Detection

Traverses the DOM and finds elements where content overflows its container. Skips elements with intentional scroll (`overflow: auto/scroll`).

```ts
import { test, expect } from "@playwright/test";
import { findOverflowingElements, formatOverflowReport } from "@my-own-web-services/e2e-utils";

test("no overflow", async ({ page }) => {
    await page.goto("/");
    const overflows = await findOverflowingElements(page);
    expect(overflows, formatOverflowReport(overflows)).toHaveLength(0);
});
```

Options:

```ts
findOverflowingElements(page, {
    tolerance: 2, // pixel tolerance (default: 1)
});
```

### Page-Level Horizontal Overflow

`findOverflowingElements` compares each element with its own box. It cannot see an element that sticks out of the viewport while no ancestor overflows (a `position: fixed` bar wider than the screen, a badge at `right: -40px`). `findPageOverflow` checks the page as the user sees it: the document must not scroll sideways (`scrollWidth <= clientWidth`), and no visible element may extend past the viewport's left or right edge (± `tolerance`, default 0.5 px) unless an ancestor that really clips it (non-`visible` `overflow-x` in its containing-block chain) fits inside the viewport. Visually hidden content is recognised by its computed `clip` / `clip-path`, not by class names. Run both checks — they find different bugs.

```ts
import { findPageOverflow, formatPageOverflowReport } from "@my-own-web-services/e2e-utils";

const issues = await findPageOverflow(page);
expect(issues, formatPageOverflowReport(issues)).toHaveLength(0);
```

### Accessibility (axe-core)

Full audit with the axe tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `best-practice` (exported as `DEFAULT_ACCESSIBILITY_TAGS`): color contrast, ARIA, keyboard traps, missing alt text, form labels, autocomplete tokens, landmarks, heading order, and more. Powered by `@axe-core/playwright`.

```ts
import { checkAccessibility, formatAccessibilityReport } from "@my-own-web-services/e2e-utils";

test("accessible", async ({ page }) => {
    await page.goto("/");
    const violations = await checkAccessibility(page);
    expect(violations, formatAccessibilityReport(violations)).toHaveLength(0);
});
```

Options:

```ts
checkAccessibility(page, {
    tags: ["wcag2a", "wcag2aa"],       // replaces DEFAULT_ACCESSIBILITY_TAGS
    exclude: [".third-party-widget"],   // CSS selectors to skip
    disableRules: ["color-contrast"],   // disable specific rules
});
```

For contrast-only checks (runs exactly the `color-contrast` rule, nothing else — use it for an extra per-theme contrast pass without repeating the full audit; `checkContrastOnly` is the same function):

```ts
import { checkContrast } from "@my-own-web-services/e2e-utils";

const contrastIssues = await checkContrast(page, { exclude: [".third-party-widget"] });
```

axe reports text over images as "incomplete", not as a violation — measure those yourself.

### Dark Mode / Light Mode

Automatically run any check in both color schemes:

```ts
import { testBothThemes } from "@my-own-web-services/e2e-utils";

const { light, dark } = await testBothThemes(page, (p) => checkAccessibility(p));
expect(light).toHaveLength(0);
expect(dark).toHaveLength(0);
```

### Combined Check

Run overflow (per element and page-level) + accessibility in both themes with one call:

```ts
import {
    fullCheckBothThemes,
    formatAccessibilityReport,
    formatOverflowReport,
    formatPageOverflowReport,
} from "@my-own-web-services/e2e-utils";

test("quality gate", async ({ page }) => {
    await page.goto("/");
    const { light, dark } = await fullCheckBothThemes(page);

    expect(light.accessibility, formatAccessibilityReport(light.accessibility)).toHaveLength(0);
    expect(light.overflow, formatOverflowReport(light.overflow)).toHaveLength(0);
    expect(light.pageOverflow, formatPageOverflowReport(light.pageOverflow)).toHaveLength(0);
    expect(dark.accessibility, formatAccessibilityReport(dark.accessibility)).toHaveLength(0);
    expect(dark.overflow, formatOverflowReport(dark.overflow)).toHaveLength(0);
    expect(dark.pageOverflow, formatPageOverflowReport(dark.pageOverflow)).toHaveLength(0);
});
```

### Multi-Viewport Testing

`STANDARD_VIEWPORTS` are the widths 320, 390, 768, 1024, 1440, 1920 and 2560 px. `STANDARD_VIEWPORT_SPECS` are the same widths as devices with height, pixel ratio and input:

| Name | Size | dpr | mobile / touch |
|---|---|---|---|
| `m320` | 320 × 640 | 2 | yes |
| `m390` | 390 × 844 | 3 | yes |
| `t768` | 768 × 1024 | 2 | yes |
| `d1024` | 1024 × 768 | 1 | no |
| `d1440` | 1440 × 900 | 1 | no |
| `d1920` | 1920 × 1080 | 1 | no |
| `d2560` | 2560 × 1440 | 1 | no |

Width sweep in one page (size only, height 900):

```ts
import { atAllViewports, findOverflowingElements } from "@my-own-web-services/e2e-utils";

const results = await atAllViewports(page, (p) => findOverflowingElements(p));
const failures = results.filter((r) => r.result.length > 0);
expect(failures).toHaveLength(0);
```

`deviceScaleFactor`, `isMobile` and `hasTouch` only apply when a browser context is created; a resize cannot change them. To really test the devices, either make one Playwright project per viewport:

```ts
// playwright.config.ts
import { defineConfig, devices } from "@playwright/test";
import { viewportProjects } from "@my-own-web-services/e2e-utils";

export default defineConfig({
    projects: viewportProjects(undefined, { ...devices["Desktop Chrome"] }),
});
```

or open a fresh context per viewport inside a test:

```ts
import { STANDARD_VIEWPORT_SPECS, withViewportContext, fullCheck } from "@my-own-web-services/e2e-utils";

for (const spec of STANDARD_VIEWPORT_SPECS) {
    const result = await withViewportContext(browser, spec, async (p) => {
        await p.goto("/");
        return fullCheck(p);
    }, { baseURL });
}
```

`atViewport` / `atAllViewports` accept bare widths or specs. A spec also sets its height and asserts that the page's context has its pixel ratio and touch support (`assertDeviceMatches`); on mismatch it throws instead of silently measuring the wrong device.

```ts
await atAllViewports(page, fn, [375, 1920]);
await atViewport(page, 320, (p) => findOverflowingElements(p));
```

### Formatting

All check functions return structured data. Use the format helpers for readable error messages:

```ts
import {
    formatOverflowReport,
    formatPageOverflowReport,
    formatAccessibilityReport,
    formatViewportReport,
    formatThemeReport,
} from "@my-own-web-services/e2e-utils";
```

## API Reference

| Function | Description |
|---|---|
| `findOverflowingElements(page, options?)` | Elements whose content overflows their own box |
| `findPageOverflow(page, options?)` | Page-level horizontal overflow (document scroll + elements outside the viewport) |
| `checkAccessibility(page, options?)` | Full axe audit with `DEFAULT_ACCESSIBILITY_TAGS` |
| `checkContrast(page, options?)` | Only the `color-contrast` rule |
| `checkContrastOnly(page, options?)` | Same as `checkContrast` |
| `withColorScheme(page, scheme, fn)` | Run a function with a specific color scheme |
| `testBothThemes(page, fn)` | Run a function in light and dark mode |
| `fullCheck(page, options?)` | Accessibility + overflow + page overflow in one call |
| `fullCheckBothThemes(page, options?)` | Full check in both themes |
| `atViewport(page, viewport, fn)` | Run a function at a width or a `ViewportSpec` |
| `atAllViewports(page, fn, viewports?)` | Run at all standard widths (or the given ones) |
| `withViewportContext(browser, viewport, fn, contextOptions?)` | Run in a fresh context with the viewport's size, dpr, mobile mode and touch |
| `viewportProjects(specs?, use?)` | One Playwright project per viewport |
| `contextOptionsFor(viewport)` | The context options for one viewport |
| `assertDeviceMatches(page, viewport)` | Throw when the page's dpr / touch differ from the spec |
| `formatOverflowReport(elements)` | Format overflow results as readable string |
| `formatPageOverflowReport(issues)` | Format page-overflow results as readable string |
| `formatAccessibilityReport(violations)` | Format a11y violations as readable string |
| `formatViewportReport(results, formatter, filter?)` | Format multi-viewport results |
| `formatThemeReport(results, formatter, filter?)` | Format light/dark results |

## Constants

| Constant | Value |
|---|---|
| `STANDARD_VIEWPORTS` | `[320, 390, 768, 1024, 1440, 1920, 2560]` |
| `STANDARD_VIEWPORT_SPECS` | the device table above |
| `DEFAULT_VIEWPORT_HEIGHT` | `900` (height for bare widths) |
| `DEFAULT_ACCESSIBILITY_TAGS` | `["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]` |
| `CONTRAST_RULES` | `["color-contrast"]` |

## Self-tests

`pnpm test:docker` builds, type-checks and runs the package's Playwright tests in the official Playwright image matching the pinned `@playwright/test` (reproducible). `pnpm test` runs them on the host (on NixOS set `PLAYWRIGHT_CHROMIUM_PATH`).
