import type { Page } from "@playwright/test";

/**
 * One viewport of the test matrix.
 *
 * `width` × `height` is applied with `page.setViewportSize()`. The device
 * properties (`deviceScaleFactor`, `isMobile`, `hasTouch`) can NOT be changed
 * on an existing page — Playwright only applies them when a browser context is
 * created. Use {@link viewportProjects} (one Playwright project per viewport)
 * or {@link withViewportContext} (a fresh context per viewport) to really run
 * under them. {@link atViewport} verifies that the page it is given already
 * matches them and throws otherwise, so a test can never silently claim a
 * 3× touch phone while measuring a 1× desktop.
 */
export interface ViewportSpec {
    /** Stable name, used for Playwright project names and reports (e.g. `m390`). */
    readonly name: string;
    readonly width: number;
    readonly height: number;
    readonly deviceScaleFactor?: number;
    readonly isMobile?: boolean;
    readonly hasTouch?: boolean;
}

/** Height used when a viewport is given as a bare width. */
export const DEFAULT_VIEWPORT_HEIGHT = 900;

/**
 * Widths every page must be checked at: small phone, phone, tablet, laptop,
 * desktop, full HD, QHD.
 */
export const STANDARD_VIEWPORTS = [320, 390, 768, 1024, 1440, 1920, 2560] as const;

/**
 * The same widths as real devices: typical height, pixel density and input.
 * Phones and the tablet are mobile + touch with dpr > 1; desktops are 1×
 * pointer devices.
 */
export const STANDARD_VIEWPORT_SPECS: readonly ViewportSpec[] = [
    { name: `m320`, width: 320, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    { name: `m390`, width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
    { name: `t768`, width: 768, height: 1024, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    { name: `d1024`, width: 1024, height: 768, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
    { name: `d1440`, width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
    { name: `d1920`, width: 1920, height: 1080, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
    { name: `d2560`, width: 2560, height: 1440, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
];

/** A bare width (size only, height {@link DEFAULT_VIEWPORT_HEIGHT}) or a full spec. */
export type ViewportInput = number | ViewportSpec;

/** Normalise a bare width to a spec without device properties (size only). */
export const resolveViewport = (viewport: ViewportInput): ViewportSpec =>
    typeof viewport === "number"
        ? { name: `w${viewport}`, width: viewport, height: DEFAULT_VIEWPORT_HEIGHT }
        : viewport;

export interface ViewportContextOptions {
    viewport: { width: number; height: number };
    deviceScaleFactor?: number;
    isMobile?: boolean;
    hasTouch?: boolean;
}

/** The context options that realise a viewport (for `browser.newContext()` or a project's `use`). */
export const contextOptionsFor = (viewport: ViewportInput): ViewportContextOptions => {
    const spec = resolveViewport(viewport);
    const options: ViewportContextOptions = { viewport: { width: spec.width, height: spec.height } };
    if (spec.deviceScaleFactor !== undefined) options.deviceScaleFactor = spec.deviceScaleFactor;
    if (spec.isMobile !== undefined) options.isMobile = spec.isMobile;
    if (spec.hasTouch !== undefined) options.hasTouch = spec.hasTouch;
    return options;
};

/**
 * One Playwright project per viewport, for `defineConfig({ projects })`.
 * `use` (browser channel, `baseURL`, `launchOptions`, …) is merged under each
 * viewport's own options.
 */
export const viewportProjects = <U extends object = Record<string, never>>(
    specs: readonly ViewportSpec[] = STANDARD_VIEWPORT_SPECS,
    use?: U
): { name: string; use: U & ViewportContextOptions }[] =>
    specs.map((spec) => ({
        name: spec.name,
        use: { ...(use ?? ({} as U)), ...contextOptionsFor(spec) },
    }));

/**
 * Throw when the page's context does not provide the spec's pixel density or
 * touch support. `isMobile` has no reliable in-page signal and is not checked.
 */
export const assertDeviceMatches = async (page: Page, viewport: ViewportInput): Promise<void> => {
    const spec = resolveViewport(viewport);
    if (spec.deviceScaleFactor === undefined && spec.hasTouch === undefined) return;
    const state = await page.evaluate(() => ({
        devicePixelRatio: window.devicePixelRatio,
        maxTouchPoints: navigator.maxTouchPoints,
    }));
    const problems: string[] = [];
    if (spec.deviceScaleFactor !== undefined && state.devicePixelRatio !== spec.deviceScaleFactor) {
        problems.push(`devicePixelRatio is ${state.devicePixelRatio}, expected ${spec.deviceScaleFactor}`);
    }
    const touch = state.maxTouchPoints > 0;
    if (spec.hasTouch !== undefined && touch !== spec.hasTouch) {
        problems.push(
            `touch is ${touch ? "on" : "off"} (maxTouchPoints ${state.maxTouchPoints}), expected ${spec.hasTouch ? "on" : "off"}`
        );
    }
    if (problems.length > 0) {
        throw new Error(
            `Viewport ${spec.name} (${spec.width}x${spec.height}) needs a browser context created with its device options: ` +
                `${problems.join("; ")}. deviceScaleFactor / isMobile / hasTouch only apply at context creation — ` +
                `use viewportProjects() or withViewportContext(), or pass a bare width to check the size only.`
        );
    }
};

/**
 * Resize the page to `viewport` and run `fn`. A bare width keeps the legacy
 * behaviour (height {@link DEFAULT_VIEWPORT_HEIGHT}, device untouched); a spec
 * also sets its height and asserts its device properties via
 * {@link assertDeviceMatches}.
 */
export const atViewport = async <T>(
    page: Page,
    viewport: ViewportInput,
    fn: (page: Page) => Promise<T>
): Promise<T> => {
    const spec = resolveViewport(viewport);
    await page.setViewportSize({ width: spec.width, height: spec.height });
    await assertDeviceMatches(page, spec);
    await page.waitForTimeout(300);
    return fn(page);
};

export interface ViewportResult<T> {
    /** The viewport width in CSS pixels. */
    readonly viewport: number;
    /** The full viewport the result was measured at. */
    readonly spec: ViewportSpec;
    readonly result: T;
}

export const atAllViewports = async <T>(
    page: Page,
    fn: (page: Page) => Promise<T>,
    viewports: readonly ViewportInput[] = STANDARD_VIEWPORTS
): Promise<ViewportResult<T>[]> => {
    const results: ViewportResult<T>[] = [];
    for (const vp of viewports) {
        const spec = resolveViewport(vp);
        const result = await atViewport(page, spec, fn);
        results.push({ viewport: spec.width, spec, result });
    }
    return results;
};

/** Structural subset of Playwright's `Browser` (keeps this module free of a runtime import). */
export interface ViewportBrowser {
    newContext(options?: Record<string, unknown>): Promise<{
        newPage(): Promise<Page>;
        close(): Promise<void>;
    }>;
}

/**
 * Run `fn` in a fresh browser context that really has the viewport's size,
 * pixel density, mobile mode and touch support. `contextOptions` (`baseURL`,
 * `colorScheme`, `storageState`, …) are merged under the viewport options.
 * The context is always closed afterwards.
 */
export const withViewportContext = async <T>(
    browser: ViewportBrowser,
    viewport: ViewportInput,
    fn: (page: Page) => Promise<T>,
    contextOptions: Record<string, unknown> = {}
): Promise<T> => {
    const context = await browser.newContext({ ...contextOptions, ...contextOptionsFor(viewport) });
    try {
        const page = await context.newPage();
        return await fn(page);
    } finally {
        await context.close();
    }
};
