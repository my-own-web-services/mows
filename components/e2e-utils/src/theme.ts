import type { Page } from "@playwright/test";
import { checkAccessibility, type AccessibilityOptions, type AccessibilityViolation } from "./accessibility.js";
import { findOverflowingElements, type OverflowingElement, type OverflowOptions } from "./overflow.js";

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
}

export interface FullCheckResult {
    readonly accessibility: AccessibilityViolation[];
    readonly overflow: OverflowingElement[];
}

export const fullCheck = async (
    page: Page,
    options?: FullCheckOptions
): Promise<FullCheckResult> => {
    const [accessibility, overflow] = await Promise.all([
        checkAccessibility(page, options?.accessibilityOptions),
        findOverflowingElements(page, options?.overflowOptions),
    ]);
    return { accessibility, overflow };
};

export const fullCheckBothThemes = async (
    page: Page,
    options?: FullCheckOptions
): Promise<ThemeTestResult<FullCheckResult>> => {
    return testBothThemes(page, (p) => fullCheck(p, options));
};
