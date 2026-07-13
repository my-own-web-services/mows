import type { Page } from "@playwright/test";

export const STANDARD_VIEWPORTS = [320, 768, 1024, 1440, 2560] as const;

export const atViewport = async <T>(
    page: Page,
    width: number,
    fn: (page: Page) => Promise<T>
): Promise<T> => {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    return fn(page);
};

export interface ViewportResult<T> {
    readonly viewport: number;
    readonly result: T;
}

export const atAllViewports = async <T>(
    page: Page,
    fn: (page: Page) => Promise<T>,
    viewports: readonly number[] = STANDARD_VIEWPORTS
): Promise<ViewportResult<T>[]> => {
    const results: ViewportResult<T>[] = [];
    for (const vp of viewports) {
        const result = await atViewport(page, vp, fn);
        results.push({ viewport: vp, result });
    }
    return results;
};
