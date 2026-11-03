import { expect, test } from "@playwright/test";
import {
    CONTRAST_RULES,
    DEFAULT_ACCESSIBILITY_TAGS,
    checkAccessibility,
    checkContrast,
    checkContrastOnly,
    formatAccessibilityReport,
} from "../src/index.js";

// A complete, otherwise clean document: one main landmark, one h1, lang +
// title, so each fixture below carries exactly the violations it is about.
const doc = (body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>fixture</title>
<style>body { font: 16px/1.5 sans-serif; color: #000; background: #fff; }</style></head>
<body><main><h1>Fixture</h1>${body}</main></body></html>`;

const ids = (violations: { id: string }[]) => violations.map((v) => v.id).sort();

test("the default tags are WCAG 2.0 + 2.1 A/AA plus best-practice", () => {
    expect([...DEFAULT_ACCESSIBILITY_TAGS]).toEqual(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]);
    expect([...CONTRAST_RULES]).toEqual(["color-contrast"]);
});

test("a clean document has no violations", async ({ page }) => {
    await page.setContent(doc("<p>Plain text.</p>"));
    const violations = await checkAccessibility(page);
    expect(violations, formatAccessibilityReport(violations)).toEqual([]);
});

test("the default audit includes WCAG 2.1 AA rules (autocomplete-valid, 1.3.5)", async ({ page }) => {
    await page.setContent(doc(`<label for="e">E-mail</label><input id="e" autocomplete="nonsense-token">`));
    expect(ids(await checkAccessibility(page))).toContain("autocomplete-valid");
    // ...which the old WCAG 2.0-only default did not run.
    expect(ids(await checkAccessibility(page, { tags: ["wcag2a", "wcag2aa"] }))).not.toContain("autocomplete-valid");
});

test("the default audit includes best-practice rules (region, heading order)", async ({ page }) => {
    await page.setContent(`<!doctype html><html lang="en"><head><title>x</title></head>
        <body><main><h1>A</h1><h3>skipped a level</h3></main><p>outside every landmark</p></body></html>`);
    const found = ids(await checkAccessibility(page));
    expect(found).toContain("region");
    expect(found).toContain("heading-order");
    expect(ids(await checkAccessibility(page, { tags: ["wcag2a", "wcag2aa"] }))).toEqual([]);
});

test("disableRules and exclude still apply to the full audit", async ({ page }) => {
    await page.setContent(doc(`<div id="third-party"><img src="data:," width="10" height="10"></div>`));
    expect(ids(await checkAccessibility(page))).toContain("image-alt");
    expect(ids(await checkAccessibility(page, { disableRules: ["image-alt"] }))).not.toContain("image-alt");
    expect(ids(await checkAccessibility(page, { exclude: ["#third-party"] }))).not.toContain("image-alt");
});

const contrastFixture = doc(`
    <p id="faint" style="color:#bbb;background:#fff">faint text</p>
    <img src="data:," width="10" height="10">
    <h3>skipped heading level</h3>`);

for (const [name, check] of [
    ["checkContrast", checkContrast],
    ["checkContrastOnly", checkContrastOnly],
] as const) {
    test(`${name} reports contrast and nothing else`, async ({ page }) => {
        await page.setContent(contrastFixture);
        // The full audit sees all three problems ...
        expect(ids(await checkAccessibility(page))).toEqual(["color-contrast", "heading-order", "image-alt"]);
        // ... the contrast check only the contrast one.
        const violations = await check(page);
        expect(ids(violations)).toEqual(["color-contrast"]);
        expect(violations[0].nodes.map((n) => n.target.join(" "))).toEqual(["#faint"]);
    });

    test(`${name} honours exclude`, async ({ page }) => {
        await page.setContent(contrastFixture);
        expect(await check(page, { exclude: ["#faint"] })).toEqual([]);
    });
}
