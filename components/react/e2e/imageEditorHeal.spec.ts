import { test, expect } from "@playwright/test";

// Heal / spot-removal behaviour (#157):
//  - Clicking a spot must place it AND show the Lightroom-style indicator — a TARGET
//    ring, a SOURCE ring and an arrow between them — so the clone origin is visible.
//  - A plain click (no drag) must keep the AUTO-PICKED source, offset from the target,
//    so the heal works immediately (it used to be wiped by the first pointermove, making
//    it look like you had to pick the source by hand).

test(`a heal click shows the source/target/arrow indicator with an offset auto-source`, async ({ page }) => {
    await page.goto(`/ImageEditor`);
    await page.getByRole(`button`, { name: /open editor/i }).click();

    const canvas = page.locator(`canvas.object-contain`).first();
    await expect(canvas).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500);

    // Switch to the Spot-removal tool.
    await page.getByRole(`tab`, { name: `Spot removal` }).click();
    const overlay = page.locator(`[data-testid="spot-overlay"]`);
    await expect(overlay).toBeVisible();

    // A plain click (real pointer — so pointer capture works) places a spot.
    const box = await canvas.boundingBox();
    if (!box) throw new Error(`editor canvas has no bounding box`);
    await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.42);

    // The indicator renders: an arrow (line + arrowhead) and TWO rings (source + target).
    const indicator = page.locator(`[data-testid="spot-indicators"]`);
    await expect(indicator).toBeVisible();
    await expect(indicator.locator(`circle`)).toHaveCount(2);
    await expect(indicator.locator(`line`)).toHaveCount(1);
    await expect(indicator.locator(`polygon`)).toHaveCount(1);

    // The auto-picked SOURCE must be offset from the TARGET (not heal-from-itself).
    const geom = await indicator.evaluate((svg) => {
        const circles = [...svg.querySelectorAll(`circle`)];
        return circles.map((c) => ({
            cx: Number(c.getAttribute(`cx`)),
            cy: Number(c.getAttribute(`cy`)),
            dashed: !!c.getAttribute(`stroke-dasharray`),
        }));
    });
    const source = geom.find((c) => c.dashed);
    const target = geom.find((c) => !c.dashed);
    expect(source, `a dashed source ring`).toBeTruthy();
    expect(target, `a solid target ring`).toBeTruthy();
    const distance = Math.hypot(source!.cx - target!.cx, source!.cy - target!.cy);
    expect(distance, `source must be offset from target (auto-source), got ${distance}px`).toBeGreaterThan(5);
});
