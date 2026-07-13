import type { AccessibilityViolation } from "./accessibility.js";
import type { OverflowingElement } from "./overflow.js";
import type { ThemeTestResult } from "./theme.js";
import type { ViewportResult } from "./viewports.js";

export const formatOverflowReport = (elements: OverflowingElement[]): string => {
    if (elements.length === 0) return "";
    return elements
        .map(
            (el) =>
                `[${el.axis}] ${el.selector} (${el.tagName}) — ` +
                `scroll ${el.scrollWidth}x${el.scrollHeight} > ` +
                `client ${el.clientWidth}x${el.clientHeight}`
        )
        .join("\n");
};

export const formatAccessibilityReport = (violations: AccessibilityViolation[]): string => {
    if (violations.length === 0) return "";
    return violations
        .map(
            (v) =>
                `[${v.impact ?? "unknown"}] ${v.id}: ${v.description}\n` +
                v.nodes
                    .map((n) => `  ${n.target.join(", ")} — ${n.failureSummary ?? n.html}`)
                    .join("\n")
        )
        .join("\n\n");
};

export const formatViewportReport = <T>(
    results: ViewportResult<T>[],
    formatter: (result: T) => string,
    filter?: (result: T) => boolean
): string => {
    const lines: string[] = [];
    for (const { viewport, result } of results) {
        if (filter && !filter(result)) continue;
        const formatted = formatter(result);
        if (formatted) {
            lines.push(`--- ${viewport}px ---\n${formatted}`);
        }
    }
    return lines.join("\n\n");
};

export const formatThemeReport = <T>(
    results: ThemeTestResult<T>,
    formatter: (result: T) => string,
    filter?: (result: T) => boolean
): string => {
    const lines: string[] = [];
    for (const [theme, result] of Object.entries(results) as [string, T][]) {
        if (filter && !filter(result)) continue;
        const formatted = formatter(result);
        if (formatted) {
            lines.push(`=== ${theme} mode ===\n${formatted}`);
        }
    }
    return lines.join("\n\n");
};
