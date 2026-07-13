import { test, expect, type Page } from "@playwright/test";

// Two spot-tool features:
//  (A) Auto-detect dust/lens spots — a button scans the image (off-thread) and adds the
//      found spots as heal patches, each shown with the source/target/arrow indicator.
//  (B) Photoshop-style brush resize: Alt + right-drag over the canvas resizes the spot
//      brush (horizontal = size), with the brush ring updating live.

const openSpotTool = async (page: Page) => {
    await page.goto(`/ImageEditor`);
    await page.getByRole(`button`, { name: /open editor/i }).click();
    const canvas = page.locator(`canvas.object-contain`).first();
    await expect(canvas).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(2500); // the worker decodes the source off-thread
    await page.getByRole(`tab`, { name: `Spot removal` }).click();
    await expect(page.locator(`[data-testid="spot-overlay"]`)).toBeVisible();
    return canvas;
};

test(`auto-detect adds heal spots with the source/target indicator`, async ({ page }) => {
    await openSpotTool(page);

    await page.getByTestId(`spot-autodetect`).click();

    // The sample's sky carries many sensor-dust spots; the detector finds them all (≥18
    // ground-truth marks were verified). Each shows the indicator (target + source rings +
    // arrow), so a working detector yields many circles — a regression to the old
    // single-false-positive detector would fail this.
    const indicator = page.locator(`[data-testid="spot-indicators"]`);
    await expect(indicator).toBeVisible({ timeout: 10_000 });
    const circles = await indicator.locator(`circle`).count();
    expect(circles, `~26 spots × 2 rings — a broken detector would find ≈1`).toBeGreaterThanOrEqual(30);
});

test(`Alt + right-drag resizes the spot brush (Photoshop)`, async ({ page }) => {
    const canvas = await openSpotTool(page);
    const box = await canvas.boundingBox();
    if (!box) throw new Error(`canvas has no box`);
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    const ring = page.locator(`[data-testid="brush-preview"]`);
    // Hover to show the ring at the current size.
    await page.mouse.move(cx, cy);
    await page.mouse.move(cx + 1, cy); // nudge so the ring positions
    const widthBefore = parseFloat(await ring.evaluate((el) => (el as HTMLElement).style.width || `0`));

    // Alt + RIGHT-drag to the right → bigger brush.
    await page.keyboard.down(`Alt`);
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: `right` });
    await page.mouse.move(cx + 140, cy, { steps: 6 });
    const widthDuring = parseFloat(await ring.evaluate((el) => (el as HTMLElement).style.width || `0`));
    await page.mouse.up({ button: `right` });
    await page.keyboard.up(`Alt`);

    expect(widthDuring, `dragging right grows the brush ring (${widthBefore} → ${widthDuring})`).toBeGreaterThan(widthBefore);
});

test(`hovering a committed spot shows a hand cursor; target + source rings drag independently`, async ({ page }) => {
    const canvas = await openSpotTool(page);
    const box = await canvas.boundingBox();
    if (!box) throw new Error(`canvas has no box`);

    // Place one spot near the centre (a plain click commits it with an auto-source).
    const px = box.x + box.width * 0.5;
    const py = box.y + box.height * 0.42;
    await page.mouse.move(px, py);
    await page.mouse.down();
    await page.mouse.up();

    const overlay = page.locator(`[data-testid="spot-overlay"]`);
    const targetRing = page.locator(`[data-testid="spot-target-ring"]`).first();
    const sourceRing = page.locator(`[data-testid="spot-source-ring"]`).first();
    await expect(targetRing).toBeVisible();

    const centre = async (loc: typeof targetRing) => {
        const b = await loc.boundingBox();
        if (!b) throw new Error(`ring has no box`);
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };

    // Hover the target ring → hand (grab) cursor.
    await page.mouse.move(box.x + 8, box.y + 8);
    const t0 = await centre(targetRing);
    await page.mouse.move(t0.x, t0.y);
    await expect(overlay).toHaveCSS(`cursor`, `grab`);

    // Drag the TARGET ring down-right — it moves, independently.
    await page.mouse.down();
    await page.mouse.move(t0.x + 90, t0.y + 60, { steps: 8 });
    await page.mouse.up();
    const t1 = await centre(targetRing);
    expect(Math.hypot(t1.x - t0.x, t1.y - t0.y), `target ring moved`).toBeGreaterThan(40);

    // Drag the SOURCE ring left — it moves, without affecting the target.
    const s0 = await centre(sourceRing);
    const t1b = await centre(targetRing);
    await page.mouse.move(s0.x, s0.y);
    await page.mouse.down();
    await page.mouse.move(s0.x - 80, s0.y, { steps: 8 });
    await page.mouse.up();
    const s1 = await centre(sourceRing);
    const t2 = await centre(targetRing);
    expect(Math.abs(s1.x - s0.x), `source ring moved`).toBeGreaterThan(35);
    expect(Math.hypot(t2.x - t1b.x, t2.y - t1b.y), `target stayed put while moving the source`).toBeLessThan(12);
});

test(`the Visualize-spots contrast slider (SliderField) exists and enables the reveal`, async ({ page }) => {
    await openSpotTool(page);
    const visualizeButton = page.getByTestId(`spot-visualize`);
    await expect(visualizeButton).toHaveAttribute(`aria-pressed`, `false`);

    // The contrast control is now the same Lightroom-style SliderField as the tone sliders.
    const thumb = page.locator(`[data-testid="spot-visualize-amount"] [role="slider"]`);
    await expect(thumb).toBeVisible();
    await thumb.focus();
    await page.keyboard.press(`ArrowRight`); // changing it turns the reveal on
    await expect(visualizeButton).toHaveAttribute(`aria-pressed`, `true`);
});

test(`clicking a SliderField value to edit it does NOT move the slider (no layout shift)`, async ({ page }) => {
    await openSpotTool(page);
    const slider = page.locator(`[data-testid="spot-visualize-amount"] [role="slider"]`);
    const before = await slider.boundingBox();
    if (!before) throw new Error(`slider has no box`);
    // Click the value to enter edit mode (span → input).
    await page.locator(`[data-testid="spot-visualize-amount"] [data-testid="slider-field-value"]`).click();
    await expect(page.locator(`[data-testid="spot-visualize-amount"] input`)).toBeVisible();
    const after = await slider.boundingBox();
    if (!after) throw new Error(`slider has no box`);
    expect(Math.abs(after.y - before.y), `slider stays put when editing the value`).toBeLessThan(1.5);
});
