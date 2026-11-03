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
            if (style.position !== "absolute") return false;
            const clipped =
                style.clip === "rect(0px, 0px, 0px, 0px)" ||
                (style.clipPath !== "none" && style.clipPath.includes("inset"));
            // A fully clipped absolute element is invisible no matter what
            // `overflow` computes to. This matters for `<select>`: Chromium
            // forces its computed overflow to `visible`, so Radix's
            // visually-hidden native select (the form bubble behind every
            // styled <Select>) would otherwise be flagged as overflow.
            if (clipped) return true;
            const tiny = el.clientWidth <= 1 && el.clientHeight <= 1;
            return style.overflow === "hidden" && tiny;
        };

        // Intentional text clipping (Tailwind `truncate` / `line-clamp-*` and
        // the equivalent raw CSS) deliberately makes scrollWidth/scrollHeight
        // exceed the client box: the text is ellipsis-clipped, not breaking the
        // layout. Reporting these as "overflow" is a false positive — the clip
        // IS the overflow handling. We suppress the element itself but still
        // recurse into its children (a truncate box can still contain a real
        // layout overflow deeper down).
        const isIntentionalTextClip = (el: Element): boolean => {
            const style = getComputedStyle(el);
            const hiddenX = style.overflowX === "hidden" || style.overflow === "hidden";
            const hiddenY = style.overflowY === "hidden" || style.overflow === "hidden";
            // `truncate`: overflow-hidden + text-overflow:ellipsis + nowrap.
            const singleLineClip =
                hiddenX && style.textOverflow === "ellipsis" && style.whiteSpace === "nowrap";
            // `line-clamp-*`: -webkit-line-clamp with a finite line count.
            const lineClamp =
                hiddenY &&
                style.webkitLineClamp !== "none" &&
                style.webkitLineClamp !== "" &&
                style.webkitLineClamp !== "0";
            return singleLineClip || lineClamp;
        };

        const walk = (el: Element) => {
            if (isVisuallyHidden(el)) return;
            // A scroll container's own overflow is what scrolling is FOR —
            // never flag the container itself. But its SUBTREE stays in
            // scope: an early `return` here cut every descendant of an
            // `overflow-auto` panel out of the sweep (measured: ~45 % of a
            // mobile app shell's elements were never visited — exactly the
            // panel content the sweep exists to check). Recursing cannot
            // false-positive on the scrolled content being taller than the
            // port, because each element is only ever compared against ITS
            // OWN client box, never against an ancestor's.
            const intentionalScroll = isIntentionalScroll(el);

            // A zero-sized client box on an axis has no visible extent to
            // overflow — this is typically a collapsed flex item or an
            // absolutely-positioned virtual-scroll sizer (e.g. a virtualized
            // list's inner measurement div), not a layout break. Only consider
            // an axis whose client dimension is actually painted (> 0).
            const overflowH = el.clientWidth > 0 && el.scrollWidth > el.clientWidth + tol;
            const overflowV = el.clientHeight > 0 && el.scrollHeight > el.clientHeight + tol;

            if ((overflowH || overflowV) && !intentionalScroll && !isIntentionalTextClip(el)) {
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
