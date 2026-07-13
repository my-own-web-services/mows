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

### Accessibility (axe-core)

Full WCAG 2.0 AA audit including color contrast, ARIA, keyboard traps, missing alt text, form labels, and more. Powered by `@axe-core/playwright`.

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
    tags: ["wcag2a", "wcag2aa"],       // WCAG rule sets (default)
    exclude: [".third-party-widget"],   // CSS selectors to skip
    disableRules: ["color-contrast"],   // disable specific rules
});
```

For contrast-only checks:

```ts
import { checkContrastOnly } from "@my-own-web-services/e2e-utils";

const contrastIssues = await checkContrastOnly(page);
```

### Dark Mode / Light Mode

Automatically run any check in both color schemes:

```ts
import { testBothThemes } from "@my-own-web-services/e2e-utils";

const { light, dark } = await testBothThemes(page, (p) => checkAccessibility(p));
expect(light).toHaveLength(0);
expect(dark).toHaveLength(0);
```

### Combined Check

Run overflow + accessibility in both themes with one call:

```ts
import { fullCheckBothThemes, formatAccessibilityReport, formatOverflowReport } from "@my-own-web-services/e2e-utils";

test("quality gate", async ({ page }) => {
    await page.goto("/");
    const { light, dark } = await fullCheckBothThemes(page);

    expect(light.accessibility, formatAccessibilityReport(light.accessibility)).toHaveLength(0);
    expect(light.overflow, formatOverflowReport(light.overflow)).toHaveLength(0);
    expect(dark.accessibility, formatAccessibilityReport(dark.accessibility)).toHaveLength(0);
    expect(dark.overflow, formatOverflowReport(dark.overflow)).toHaveLength(0);
});
```

### Multi-Viewport Testing

Run checks at standard responsive breakpoints (320, 768, 1024, 1440, 2560px):

```ts
import { atAllViewports, findOverflowingElements } from "@my-own-web-services/e2e-utils";

const results = await atAllViewports(page, (p) => findOverflowingElements(p));
const failures = results.filter((r) => r.result.length > 0);
expect(failures).toHaveLength(0);
```

Custom viewports:

```ts
await atAllViewports(page, fn, [375, 1920]);
```

Single viewport:

```ts
import { atViewport } from "@my-own-web-services/e2e-utils";

const result = await atViewport(page, 320, (p) => findOverflowingElements(p));
```

### Formatting

All check functions return structured data. Use the format helpers for readable error messages:

```ts
import {
    formatOverflowReport,
    formatAccessibilityReport,
    formatViewportReport,
    formatThemeReport,
} from "@my-own-web-services/e2e-utils";
```

## API Reference

| Function | Description |
|---|---|
| `findOverflowingElements(page, options?)` | Find all overflowing elements on the page |
| `checkAccessibility(page, options?)` | Full WCAG 2.0 AA audit |
| `checkContrast(page, options?)` | WCAG AA audit filtered to contrast rules |
| `checkContrastOnly(page, options?)` | Only the `color-contrast` rule |
| `withColorScheme(page, scheme, fn)` | Run a function with a specific color scheme |
| `testBothThemes(page, fn)` | Run a function in light and dark mode |
| `fullCheck(page, options?)` | Accessibility + overflow in one call |
| `fullCheckBothThemes(page, options?)` | Full check in both themes |
| `atViewport(page, width, fn)` | Run a function at a specific viewport width |
| `atAllViewports(page, fn, viewports?)` | Run at all standard viewports |
| `formatOverflowReport(elements)` | Format overflow results as readable string |
| `formatAccessibilityReport(violations)` | Format a11y violations as readable string |
| `formatViewportReport(results, formatter, filter?)` | Format multi-viewport results |
| `formatThemeReport(results, formatter, filter?)` | Format light/dark results |

## Constants

| Constant | Value |
|---|---|
| `STANDARD_VIEWPORTS` | `[320, 768, 1024, 1440, 2560]` |
