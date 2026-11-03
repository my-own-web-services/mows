import type { Page } from "@playwright/test";
import { checkAccessibility, type AccessibilityOptions, type AccessibilityViolation } from "./accessibility.js";
import { findOverflowingElements, type OverflowingElement, type OverflowOptions } from "./overflow.js";
import { findPageOverflow, type PageOverflowIssue, type PageOverflowOptions } from "./pageOverflow.js";

export type ColorScheme = "light" | "dark";

export interface ThemeTestResult<T> {
    readonly light: T;
    readonly dark: T;
}

export const withColorScheme = async <T>(
    page: Page,
    scheme: ColorScheme,
    fn: (page: Page) => Promise<T>
): Promise<T> => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(300);
    return fn(page);
};

export const testBothThemes = async <T>(
    page: Page,
    fn: (page: Page) => Promise<T>
): Promise<ThemeTestResult<T>> => {
    const light = await withColorScheme(page, "light", fn);
    const dark = await withColorScheme(page, "dark", fn);
    return { light, dark };
};

export interface FullCheckOptions {
    readonly accessibilityOptions?: AccessibilityOptions;
    readonly overflowOptions?: OverflowOptions;
    readonly pageOverflowOptions?: PageOverflowOptions;
}

export interface FullCheckResult {
    readonly accessibility: AccessibilityViolation[];
    /** Elements overflowing their own box ({@link findOverflowingElements}). */
    readonly overflow: OverflowingElement[];
    /** Page-level horizontal overflow ({@link findPageOverflow}). */
    readonly pageOverflow: PageOverflowIssue[];
}

export const fullCheck = async (
    page: Page,
    options?: FullCheckOptions
): Promise<FullCheckResult> => {
    // Sequential on purpose: the page-overflow pass scrolls to the left edge,
    // which must not race with axe or the element sweep.
    const pageOverflow = await findPageOverflow(page, options?.pageOverflowOptions);
    const overflow = await findOverflowingElements(page, options?.overflowOptions);
    const accessibility = await checkAccessibility(page, options?.accessibilityOptions);
    return { accessibility, overflow, pageOverflow };
};

export const fullCheckBothThemes = async (
    page: Page,
    options?: FullCheckOptions
): Promise<ThemeTestResult<FullCheckResult>> => {
    return testBothThemes(page, (p) => fullCheck(p, options));
};
