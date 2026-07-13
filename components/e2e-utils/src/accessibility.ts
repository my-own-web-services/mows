import type { Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

export interface AccessibilityViolation {
    readonly id: string;
    readonly impact: string | undefined;
    readonly description: string;
    readonly helpUrl: string;
    readonly nodes: readonly {
        readonly html: string;
        readonly target: readonly string[];
        readonly failureSummary: string | undefined;
    }[];
}

export interface AccessibilityOptions {
    readonly tags?: string[];
    readonly exclude?: string[];
    readonly disableRules?: string[];
}

const DEFAULT_TAGS = ["wcag2a", "wcag2aa"];

// AxeBuilder's constructor expects playwright-core's Page type, which may
// differ nominally from @playwright/test's Page when versions diverge.
// The types are structurally identical at runtime — the cast is safe.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const axe = (page: Page) => new AxeBuilder({ page: page as any });

const runAxe = async (
    page: Page,
    options?: AccessibilityOptions
): Promise<AccessibilityViolation[]> => {
    let builder = axe(page).withTags(options?.tags ?? DEFAULT_TAGS);

    if (options?.exclude) {
        for (const selector of options.exclude) {
            builder = builder.exclude(selector);
        }
    }

    if (options?.disableRules) {
        builder = builder.disableRules(options.disableRules);
    }

    const results = await builder.analyze();

    return results.violations.map((v) => ({
        id: v.id,
        impact: v.impact ?? undefined,
        description: v.description,
        helpUrl: v.helpUrl,
        nodes: v.nodes.map((n) => ({
            html: n.html,
            target: n.target.map(String),
            failureSummary: n.failureSummary ?? undefined,
        })),
    }));
};

export const checkAccessibility = async (
    page: Page,
    options?: AccessibilityOptions
): Promise<AccessibilityViolation[]> => {
    return runAxe(page, options);
};

export const checkContrast = async (
    page: Page,
    options?: Omit<AccessibilityOptions, "tags">
): Promise<AccessibilityViolation[]> => {
    return runAxe(page, {
        ...options,
        tags: ["wcag2aa"],
        disableRules: [
            ...(options?.disableRules ?? []),
            ...EVERYTHING_EXCEPT_CONTRAST,
        ],
    });
};

const EVERYTHING_EXCEPT_CONTRAST: string[] = [];

export const checkContrastOnly = async (
    page: Page,
    options?: Omit<AccessibilityOptions, "tags">
): Promise<AccessibilityViolation[]> => {
    let builder = axe(page).withRules(["color-contrast"]);

    if (options?.exclude) {
        for (const selector of options.exclude) {
            builder = builder.exclude(selector);
        }
    }

    const results = await builder.analyze();

    return results.violations.map((v) => ({
        id: v.id,
        impact: v.impact ?? undefined,
        description: v.description,
        helpUrl: v.helpUrl,
        nodes: v.nodes.map((n) => ({
            html: n.html,
            target: n.target.map(String),
            failureSummary: n.failureSummary ?? undefined,
        })),
    }));
};
