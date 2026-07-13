import type { Page } from "@playwright/test";

export interface OverflowingElement {
    readonly selector: string;
    readonly tagName: string;
    readonly textContent: string;
    readonly scrollWidth: number;
    readonly clientWidth: number;
    readonly scrollHeight: number;
    readonly clientHeight: number;
    readonly axis: "horizontal" | "vertical" | "both";
}

export interface OverflowOptions {
    readonly tolerance?: number;
}

const buildOverflowScript = (tolerance: number) => {
    return (tol: number) => {
        const results: {
            selector: string;
            tagName: string;
            textContent: string;
            scrollWidth: number;
            clientWidth: number;
            scrollHeight: number;
            clientHeight: number;
            axis: "horizontal" | "vertical" | "both";
        }[] = [];

        const buildSelector = (el: Element): string => {
            if (el.id) return `#${el.id}`;
            const parts: string[] = [];
            let current: Element | null = el;
            while (current && current !== document.body) {
                let seg = current.tagName.toLowerCase();
                if (current.className && typeof current.className === "string") {
                    const first = current.className.trim().split(/\s+/)[0];
                    if (first) seg += `.${first}`;
                }
                parts.unshift(seg);
                current = current.parentElement;
            }
            return parts.join(" > ");
        };

        const isIntentionalScroll = (el: Element): boolean => {
            const style = getComputedStyle(el);
            const scrollValues = ["auto", "scroll"];
            return (
                scrollValues.includes(style.overflowX) ||
                scrollValues.includes(style.overflowY) ||
                scrollValues.includes(style.overflow)
            );
        };

        // The screen-reader-only clip pattern (Tailwind `sr-only` and friends)
        // hides content by design: a 1×1 box with overflow:hidden + clip.
        // Its content "overflowing" is the whole point, not a layout bug.
        const isVisuallyHidden = (el: Element): boolean => {
            const style = getComputedStyle(el);
            const clipped =
                style.clip === "rect(0px, 0px, 0px, 0px)" ||
                (style.clipPath !== "none" && style.clipPath.includes("inset"));
            const tiny = el.clientWidth <= 1 && el.clientHeight <= 1;
            return style.overflow === "hidden" && (clipped || tiny) && style.position === "absolute";
        };

        const walk = (el: Element) => {
            if (isIntentionalScroll(el)) return;
            if (isVisuallyHidden(el)) return;

            const overflowH = el.scrollWidth > el.clientWidth + tol;
            const overflowV = el.scrollHeight > el.clientHeight + tol;

            if (overflowH || overflowV) {
                results.push({
                    selector: buildSelector(el),
                    tagName: el.tagName.toLowerCase(),
                    textContent: (el.textContent ?? "").slice(0, 120),
                    scrollWidth: el.scrollWidth,
                    clientWidth: el.clientWidth,
                    scrollHeight: el.scrollHeight,
                    clientHeight: el.clientHeight,
                    axis: overflowH && overflowV ? "both" : overflowH ? "horizontal" : "vertical",
                });
            }

            // CSS overflow semantics stop at the <svg> boundary: its children
            // are geometry clipped by the viewBox, and client/scroll boxes on
            // them report meaningless values.
            if (el.tagName.toLowerCase() === "svg") return;

            for (const child of el.children) {
                walk(child);
            }
        };

        walk(document.body);
        return results;
    };
};

export const findOverflowingElements = async (
    page: Page,
    options?: OverflowOptions
): Promise<OverflowingElement[]> => {
    const tolerance = options?.tolerance ?? 1;
    return page.evaluate(buildOverflowScript(tolerance), tolerance);
};
