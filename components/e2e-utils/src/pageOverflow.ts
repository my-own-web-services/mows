import type { Page } from "@playwright/test";

/**
 * Page-level horizontal overflow — the complement of
 * {@link findOverflowingElements}.
 *
 * `findOverflowingElements` compares every element with its OWN box
 * (`scrollWidth > clientWidth`). It cannot see an element that sticks out of
 * the viewport while its parent does not clip it (an absolutely positioned
 * badge at `right: -40px`, a too-wide image in an `overflow: visible`
 * column): that is a horizontal scrollbar on a phone, but no single element
 * overflows itself. This check looks at the page as the user sees it:
 *
 * - the document must not scroll sideways
 *   (`documentElement.scrollWidth <= clientWidth`), and
 * - no visible element may extend past the viewport's right edge
 *   (`clientWidth + tolerance`) or its left edge (`-tolerance`), unless an
 *   ancestor that actually clips it (non-`visible` `overflow-x`, in its
 *   containing-block chain) itself fits inside the viewport.
 *
 * Visually hidden content (the `sr-only` pattern) is recognised by its
 * computed `clip` / `clip-path`, never by class names, and skipped together
 * with its subtree, as are `display: none`, `visibility: hidden` and boxes
 * with no area.
 */

export interface PageOverflowIssue {
    /** `document`: the page itself scrolls sideways. `element`: one element sticks out. */
    readonly kind: "document" | "element";
    readonly selector: string;
    readonly tagName: string;
    readonly textContent: string;
    /** Element: bounding-box edges in CSS px. Document: `0` and `scrollWidth`. */
    readonly left: number;
    readonly right: number;
    /** `documentElement.clientWidth` (viewport width without a vertical scrollbar). */
    readonly clientWidth: number;
    /** `documentElement.scrollWidth`. */
    readonly scrollWidth: number;
}

export interface PageOverflowOptions {
    /** Sub-pixel tolerance for element edges in CSS px (default `0.5`). */
    readonly tolerance?: number;
}

const pageOverflowScript = (tol: number) => {
    const doc = document.documentElement;
    const viewportWidth = doc.clientWidth;
    const issues: {
        kind: "document" | "element";
        selector: string;
        tagName: string;
        textContent: string;
        left: number;
        right: number;
        clientWidth: number;
        scrollWidth: number;
    }[] = [];

    const buildSelector = (el: Element): string => {
        if (el.id) return `#${el.id}`;
        const parts: string[] = [];
        let current: Element | null = el;
        while (current && current !== document.body && current !== doc) {
            let seg = current.tagName.toLowerCase();
            const cls = current.getAttribute("class");
            if (cls) {
                const first = cls.trim().split(/\s+/)[0];
                if (first) seg += `.${first}`;
            }
            parts.unshift(seg);
            current = current.parentElement;
        }
        return parts.join(" > ") || el.tagName.toLowerCase();
    };

    if (doc.scrollWidth > viewportWidth) {
        issues.push({
            kind: "document",
            selector: "html",
            tagName: "html",
            textContent: "",
            left: 0,
            right: doc.scrollWidth,
            clientWidth: viewportWidth,
            scrollWidth: doc.scrollWidth,
        });
    }

    const isVisuallyHidden = (style: CSSStyleDeclaration): boolean => {
        if (style.clip === "rect(0px, 0px, 0px, 0px)") return true;
        const clipPath = style.clipPath;
        // `inset(50%)` (Tailwind sr-only) and similar collapse the box to nothing.
        return /^inset\(\s*50%/.test(clipPath) || /^inset\(\s*100%/.test(clipPath);
    };

    const establishesContainingBlockForFixed = (style: CSSStyleDeclaration): boolean =>
        style.transform !== "none" ||
        style.perspective !== "none" ||
        style.filter !== "none" ||
        (style.backdropFilter !== undefined && style.backdropFilter !== "none" && style.backdropFilter !== "") ||
        /\b(paint|layout|strict|content)\b/.test(style.contain) ||
        /\b(transform|perspective|filter)\b/.test(style.willChange);

    /** The element whose box is `el`'s containing block, or null for the viewport / initial block. */
    const containingBlock = (el: Element, style: CSSStyleDeclaration): Element | null => {
        const position = style.position;
        if (position !== "absolute" && position !== "fixed") return el.parentElement;
        for (let p = el.parentElement; p; p = p.parentElement) {
            const ps = getComputedStyle(p);
            if (establishesContainingBlockForFixed(ps)) return p;
            if (position === "absolute" && ps.position !== "static") return p;
        }
        return null;
    };

    const fitsViewport = (rect: DOMRect): boolean => rect.right <= viewportWidth + tol && rect.left >= -tol;

    /** True when an ancestor that really clips `el` horizontally fits the viewport. */
    const clippedByFittingAncestor = (el: Element, style: CSSStyleDeclaration): boolean => {
        let current: Element = el;
        let currentStyle = style;
        for (;;) {
            const cb = containingBlock(current, currentStyle);
            if (!cb || cb === doc || cb === document.body) return false;
            const cbStyle = getComputedStyle(cb);
            // `overflow` does not apply to inline boxes or `display: contents`.
            const canClip = cbStyle.display !== "inline" && cbStyle.display !== "contents";
            if (canClip && cbStyle.overflowX !== "visible" && fitsViewport(cb.getBoundingClientRect())) return true;
            current = cb;
            currentStyle = cbStyle;
        }
    };

    const walk = (el: Element) => {
        const style = getComputedStyle(el);
        if (style.display === "none") return;
        if (isVisuallyHidden(style)) return;
        const rect = el.getBoundingClientRect();
        const visible = style.visibility === "visible" && rect.width > 0 && rect.height > 0;
        if (visible && !fitsViewport(rect) && !clippedByFittingAncestor(el, style)) {
            issues.push({
                kind: "element",
                selector: buildSelector(el),
                tagName: el.tagName.toLowerCase(),
                textContent: (el.textContent ?? "").trim().slice(0, 120),
                left: Math.round(rect.left * 100) / 100,
                right: Math.round(rect.right * 100) / 100,
                clientWidth: viewportWidth,
                scrollWidth: doc.scrollWidth,
            });
        }
        for (const child of el.children) walk(child);
    };

    for (const child of document.body.children) walk(child);
    return issues;
};

/**
 * Find page-level horizontal overflow (see module comment). Returns an empty
 * array when the page fits; the first entry is the `document` issue when the
 * page scrolls sideways. Scrolls the page to the left edge first, so element
 * positions are measured against the unscrolled viewport.
 */
export const findPageOverflow = async (
    page: Page,
    options?: PageOverflowOptions
): Promise<PageOverflowIssue[]> => {
    const tolerance = options?.tolerance ?? 0.5;
    await page.evaluate(() => window.scrollTo({ left: 0, top: window.scrollY, behavior: "instant" }));
    return page.evaluate(pageOverflowScript, tolerance);
};
