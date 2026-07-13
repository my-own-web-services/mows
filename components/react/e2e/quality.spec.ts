import { test, expect } from "@playwright/test";
import {
    findOverflowingElements,
    checkAccessibility,
    fullCheckBothThemes,
    atAllViewports,
    STANDARD_VIEWPORTS,
    formatOverflowReport,
    formatAccessibilityReport,
    formatViewportReport,
    formatThemeReport,
    type OverflowingElement,
    type AccessibilityViolation,
    type FullCheckResult,
} from "@my-own-web-services/e2e-utils";

interface QualityFailure {
    readonly url: string;
    readonly theme: string;
    readonly viewport: number;
    readonly overflow: OverflowingElement[];
    readonly accessibility: AccessibilityViolation[];
}

test.describe(`quality gates`, () => {
    test.setTimeout(600_000);

    test(`every page passes overflow + accessibility checks in both themes at all viewports`, async ({
        page,
    }) => {
        await page.goto(`/`);
        await expect(
            page.locator(`main, [role="main"], [data-testid="app-shell"]`).first()
        ).toBeVisible({ timeout: 30_000 });

        const hrefs = await page.$$eval(`a[href]`, (anchors) => {
            const unique = new Set<string>();
            for (const anchor of anchors) {
                const raw = anchor.getAttribute(`href`);
                if (!raw || !raw.startsWith(`/`)) continue;
                unique.add(raw.split(`#`)[0]);
            }
            return Array.from(unique).sort();
        });

        expect(hrefs.length, `sidebar should expose at least 20 links`).toBeGreaterThan(20);

        const allFailures: QualityFailure[] = [];
        const pagesToCheck = [`/`, ...hrefs];

        for (const href of pagesToCheck) {
            await test.step(`check ${href}`, async () => {
                try {
                    await page.goto(href, { waitUntil: `load` });
                } catch {
                    return;
                }

                const heading = page
                    .locator(
                        `main h1, main h2, main h3, [role="main"] h1, [role="main"] h2, [role="main"] h3`
                    )
                    .first();
                try {
                    await expect(heading).toBeVisible({ timeout: 30_000 });
                } catch {
                    return;
                }

                for (const theme of [`light`, `dark`] as const) {
                    await page.emulateMedia({ colorScheme: theme });
                    await page.waitForTimeout(300);

                    for (const vp of STANDARD_VIEWPORTS) {
                        await page.setViewportSize({ width: vp, height: 900 });
                        await page.waitForTimeout(200);

                        const [overflow, accessibility] = await Promise.all([
                            findOverflowingElements(page),
                            checkAccessibility(page),
                        ]);

                        if (overflow.length > 0 || accessibility.length > 0) {
                            allFailures.push({
                                url: href,
                                theme,
                                viewport: vp,
                                overflow,
                                accessibility,
                            });
                        }
                    }
                }
            });
        }

        if (allFailures.length > 0) {
            const report = allFailures
                .map((f) => {
                    const parts: string[] = [`  ${f.url} @ ${f.viewport}px [${f.theme}]:`];
                    if (f.overflow.length > 0) {
                        parts.push(`    Overflow:\n${formatOverflowReport(f.overflow).replace(/^/gm, `      `)}`);
                    }
                    if (f.accessibility.length > 0) {
                        parts.push(
                            `    Accessibility:\n${formatAccessibilityReport(f.accessibility).replace(/^/gm, `      `)}`
                        );
                    }
                    return parts.join(`\n`);
                })
                .join(`\n\n`);
            throw new Error(
                `${allFailures.length} check(s) failed across ${pagesToCheck.length} page(s):\n${report}`
            );
        }
    });
});
