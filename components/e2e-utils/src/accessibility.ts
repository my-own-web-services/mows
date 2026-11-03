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
    /** axe tags to run; defaults to {@link DEFAULT_ACCESSIBILITY_TAGS}. */
    readonly tags?: readonly string[];
    /** CSS selectors to leave out of the audit. */
    readonly exclude?: readonly string[];
    /** axe rule ids to switch off. */
    readonly disableRules?: string[];
}

/**
 * axe tags every audit runs unless the caller passes its own `tags`: WCAG 2.0
 * and 2.1, levels A and AA, plus axe's best-practice rules (landmarks, heading
 * order, one `h1`, …). WCAG 2.1 AA is the level EN 301 549 — and with it the
 * European Accessibility Act / BFSG — refers to.
 */
export const DEFAULT_ACCESSIBILITY_TAGS: readonly string[] = [
    "wcag2a",
    "wcag2aa",
    "wcag21a",
    "wcag21aa",
    "best-practice",
];

/** The axe rule that measures text contrast (WCAG 1.4.3, level AA). */
export const CONTRAST_RULES: readonly string[] = ["color-contrast"];

// AxeBuilder's constructor expects playwright-core's Page type, which may
// differ nominally from @playwright/test's Page when versions diverge.
// The types are structurally identical at runtime — the cast is safe.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const axe = (page: Page) => new AxeBuilder({ page: page as any });

const withExcludes = (builder: AxeBuilder, exclude: readonly string[] | undefined): AxeBuilder => {
    let next = builder;
    for (const selector of exclude ?? []) {
        next = next.exclude(selector);
    }
    return next;
};

const toViolations = (results: Awaited<ReturnType<AxeBuilder["analyze"]>>): AccessibilityViolation[] =>
    results.violations.map((v) => ({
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

/** Full axe audit with {@link DEFAULT_ACCESSIBILITY_TAGS} (or `options.tags`). */
export const checkAccessibility = async (
    page: Page,
    options?: AccessibilityOptions
): Promise<AccessibilityViolation[]> => {
    let builder = withExcludes(axe(page).withTags([...(options?.tags ?? DEFAULT_ACCESSIBILITY_TAGS)]), options?.exclude);
    if (options?.disableRules && options.disableRules.length > 0) {
        builder = builder.disableRules(options.disableRules);
    }
    return toViolations(await builder.analyze());
};

/**
 * Text contrast only: runs exactly {@link CONTRAST_RULES} and nothing else, so
 * a separate contrast pass (e.g. per theme) does not repeat the full audit.
 * `disableRules` cannot apply here and is ignored; use `exclude` to skip
 * regions.
 */
export const checkContrast = async (
    page: Page,
    options?: Omit<AccessibilityOptions, "tags">
): Promise<AccessibilityViolation[]> => {
    const builder = withExcludes(axe(page).withRules([...CONTRAST_RULES]), options?.exclude);
    return toViolations(await builder.analyze());
};

/** Same as {@link checkContrast}. */
export const checkContrastOnly = checkContrast;
