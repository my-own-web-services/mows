export interface MowsTheme {
    readonly id: string;
    readonly name: string;
    readonly url?: string;
}

/** Marks the `<link>` elements this loader owns so it can dedupe an
 * already-loaded theme and prune the stylesheets of previous themes. */
const THEME_LINK_ATTR = `data-mows-theme`;

/** Remove every theme `<link>` this loader owns except the one for `keepHref`.
 * Called after the new theme stylesheet has loaded so switching back and forth
 * between URL-based themes never accumulates `<link>` elements (each duplicate
 * would otherwise win by cascade order and leak memory). */
const pruneOtherThemeLinks = (keepHref: string): void => {
    const links = document.head.querySelectorAll<HTMLLinkElement>(`link[${THEME_LINK_ATTR}]`);
    links.forEach((existing) => {
        if (existing.getAttribute(THEME_LINK_ATTR) !== keepHref) {
            existing.remove();
        }
    });
};

export const loadThemeCSS = (href: string): Promise<HTMLLinkElement> => {
    return new Promise((resolve, reject) => {
        // Already loaded this exact stylesheet — resolve immediately and drop
        // any stale theme links so only the active theme's CSS stays in <head>.
        const existing = document.head.querySelector<HTMLLinkElement>(
            `link[${THEME_LINK_ATTR}="${CSS.escape(href)}"]`
        );
        if (existing) {
            pruneOtherThemeLinks(href);
            resolve(existing);
            return;
        }

        const link = document.createElement(`link`);
        link.rel = `stylesheet`;
        link.type = `text/css`;
        link.href = href;
        link.setAttribute(THEME_LINK_ATTR, href);

        link.onload = () => {
            // The new theme is applied; remove the previous theme's link so
            // precedence stays deterministic and <head> doesn't grow per switch.
            pruneOtherThemeLinks(href);
            resolve(link);
        };
        link.onerror = () => {
            link.remove();
            reject(new Error(`Failed to load CSS: ${href}`));
        };

        document.head.appendChild(link);
    });
};

export const defaultThemes: MowsTheme[] = [
    {
        id: `system`,
        name: `System`
    },
    {
        id: `light`,
        name: `Light`
    },
    {
        id: `dark`,
        name: `Dark`
    },
    {
        id: `glass-light`,
        name: `Glass Light`
    },
    {
        id: `glass-dark`,
        name: `Glass Dark`
    }
];
