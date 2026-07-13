import { test, expect } from "@playwright/test";

// Performance guarantee (hard product requirement): the editor's INTERFACE must stay
// smooth for EVERY edit. The heavy pixel work runs in a Web Worker and the full-res
// source is downscaled to the display resolution OFF the main thread, so no interaction
// — wheel-zoom, slider drag — may freeze the main thread (and thus the cursor).
//
// This drives a sustained wheel-zoom (crossing zoom tiers, with pointer movement) and an
// exposure-slider drag while recording main-thread long tasks (PerformanceObserver
// 'longtask'), and asserts none exceeds the freeze bar. It guards against regressions
// that put the 42 MP downscale or the pixel render back on the main thread — which froze
// the cursor ~270 ms per zoom tier before the worker/off-thread rework.
//
// Runs against whatever `E2E_BASE_URL` serves (default `pnpm dev`); for the tightest bar
// build the production site first (dev-mode React adds per-render overhead):
//   pnpm build:site && E2E_BASE_URL=<preview-url> pnpm test:e2e imageEditorPerformance

interface PerfWindow extends Window {
    __editorLongTasks?: number[];
    __editorLtObserver?: PerformanceObserver;
}

// A single main-thread task longer than this is a visible cursor freeze. The old
// on-main-thread downscale produced ~270 ms tasks; the worker path produces none.
const FREEZE_MS = 150;

test(`editor stays smooth during wheel-zoom and slider edits (no main-thread freeze)`, async ({ page }) => {
    await page.goto(`/ImageEditor`);
    await page.getByRole(`button`, { name: /open editor/i }).click();

    const canvas = page.locator(`canvas.object-contain`).first();
    await expect(canvas).toBeVisible({ timeout: 20_000 });

    // Let the wasm worker load and the one-time full-resolution source upload settle —
    // that upload is not an interaction, so it is excluded from the measured window.
    await page.waitForTimeout(2500);

    await page.evaluate(() => {
        const w = window as PerfWindow;
        w.__editorLongTasks = [];
        const observer = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) w.__editorLongTasks!.push(Math.round(entry.duration));
        });
        observer.observe({ entryTypes: [`longtask`] });
        w.__editorLtObserver = observer;
    });

    const box = await canvas.boundingBox();
    if (!box) throw new Error(`editor canvas has no bounding box`);
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    // ── Sustained wheel-zoom in/out across tiers, with pointer movement. ──
    await page.mouse.move(cx, cy);
    for (let i = 0; i < 24; i++) {
        await page.mouse.move(cx + ((i * 7) % 40) - 20, cy + ((i * 5) % 20) - 10);
        await page.mouse.wheel(0, i % 8 < 4 ? -120 : 120);
        await page.waitForTimeout(16);
    }

    // ── Exposure slider drag (continuous). ──
    await page.evaluate(async () => {
        const slider = [...document.querySelectorAll(`[role="slider"]`)].find(
            (element) => element.getAttribute(`aria-valuemax`) === `1`,
        );
        if (!(slider instanceof HTMLElement)) return;
        slider.focus();
        for (let i = 0; i < 25; i++) {
            slider.dispatchEvent(new KeyboardEvent(`keydown`, { key: `ArrowRight`, bubbles: true }));
            await new Promise((resolve) => setTimeout(resolve, 16));
        }
    });

    // ── Keep moving the cursor while the debounced zoom-tier settle + worker re-downscale
    //    would land — this is the exact "cursor must stay smooth after zoom" scenario. ──
    for (let i = 0; i < 30; i++) {
        await page.mouse.move(cx + ((i * 11) % 60) - 30, cy + ((i * 3) % 20) - 10);
        await page.waitForTimeout(16);
    }

    const longTasks = await page.evaluate(() => {
        const w = window as PerfWindow;
        w.__editorLtObserver?.disconnect();
        return w.__editorLongTasks ?? [];
    });

    const worst = longTasks.length ? Math.max(...longTasks) : 0;
    test.info().annotations.push({
        type: `editor-longtasks`,
        description: `worst=${worst}ms all=[${longTasks.join(`,`)}]`,
    });
    expect(
        worst,
        `worst main-thread task during zoom + slider edits was ${worst}ms (tasks: [${longTasks.join(`,`)}]) — the interface must never freeze`,
    ).toBeLessThan(FREEZE_MS);
});
