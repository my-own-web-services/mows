import { expect, test } from "@playwright/test";
import {
    DEFAULT_VIEWPORT_HEIGHT,
    STANDARD_VIEWPORTS,
    STANDARD_VIEWPORT_SPECS,
    assertDeviceMatches,
    atAllViewports,
    atViewport,
    contextOptionsFor,
    formatViewportReport,
    viewportProjects,
    withViewportContext,
    type ViewportSpec,
} from "../src/index.js";

const measure = (page: import("@playwright/test").Page) =>
    page.evaluate(() => ({
        width: window.innerWidth,
        height: window.innerHeight,
        dpr: window.devicePixelRatio,
        touchPoints: navigator.maxTouchPoints,
        coarse: matchMedia("(pointer: coarse)").matches,
    }));

test("the standard widths are the seven house breakpoints", () => {
    expect([...STANDARD_VIEWPORTS]).toEqual([320, 390, 768, 1024, 1440, 1920, 2560]);
    expect(STANDARD_VIEWPORT_SPECS.map((s) => s.width)).toEqual([...STANDARD_VIEWPORTS]);
});

test("every standard spec has a height, a pixel ratio and an input type", () => {
    expect(STANDARD_VIEWPORT_SPECS.map((s) => [s.name, s.width, s.height, s.deviceScaleFactor, s.isMobile, s.hasTouch])).toEqual([
        ["m320", 320, 640, 2, true, true],
        ["m390", 390, 844, 3, true, true],
        ["t768", 768, 1024, 2, true, true],
        ["d1024", 1024, 768, 1, false, false],
        ["d1440", 1440, 900, 1, false, false],
        ["d1920", 1920, 1080, 1, false, false],
        ["d2560", 2560, 1440, 1, false, false],
    ]);
});

test("contextOptionsFor / viewportProjects carry the device options", () => {
    expect(contextOptionsFor(500)).toEqual({ viewport: { width: 500, height: DEFAULT_VIEWPORT_HEIGHT } });
    expect(contextOptionsFor(STANDARD_VIEWPORT_SPECS[1])).toEqual({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
    });
    const projects = viewportProjects(STANDARD_VIEWPORT_SPECS, { baseURL: "http://127.0.0.1:1" });
    expect(projects.map((p) => p.name)).toEqual(["m320", "m390", "t768", "d1024", "d1440", "d1920", "d2560"]);
    expect(projects[0].use).toEqual({
        baseURL: "http://127.0.0.1:1",
        viewport: { width: 320, height: 640 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
    });
});

test("a bare width keeps the legacy behaviour (height 900, device untouched)", async ({ page }) => {
    await page.setContent("<p>x</p>");
    const measured = await atViewport(page, 390, measure);
    expect(measured).toMatchObject({ width: 390, height: 900, dpr: 1, touchPoints: 0 });
});

for (const spec of STANDARD_VIEWPORT_SPECS) {
    test(`withViewportContext really emulates ${spec.name}`, async ({ browser }) => {
        const measured = await withViewportContext(browser, spec, async (page) => {
            await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1"><p>x</p>`);
            // atViewport on a matching context passes the device assertion.
            return atViewport(page, spec, measure);
        });
        expect(measured.width).toBe(spec.width);
        expect(measured.height).toBe(spec.height);
        expect(measured.dpr).toBe(spec.deviceScaleFactor);
        expect(measured.touchPoints > 0).toBe(spec.hasTouch);
    });
}

test("atViewport refuses a spec whose device options the context lacks", async ({ page }) => {
    await page.setContent("<p>x</p>");
    const phone = STANDARD_VIEWPORT_SPECS.find((s) => s.name === "m390") as ViewportSpec;
    await expect(atViewport(page, phone, measure)).rejects.toThrow(/devicePixelRatio is 1, expected 3; touch is off/);
    await expect(assertDeviceMatches(page, { name: "size-only", width: 390, height: 844 })).resolves.toBeUndefined();
});

test("atAllViewports defaults to the seven widths and reports the spec", async ({ page }) => {
    await page.setContent("<p>x</p>");
    const results = await atAllViewports(page, measure);
    expect(results.map((r) => r.viewport)).toEqual([...STANDARD_VIEWPORTS]);
    expect(results.map((r) => r.result.width)).toEqual([...STANDARD_VIEWPORTS]);
    expect(results.every((r) => r.spec.height === DEFAULT_VIEWPORT_HEIGHT && r.result.height === DEFAULT_VIEWPORT_HEIGHT)).toBe(true);

    const report = formatViewportReport(results, (r) => `${r.width}`);
    expect(report.split("\n")[0]).toBe("--- 320px (w320 320x900) ---");
});

test("atAllViewports accepts specs (size + height) for a matching context", async ({ browser }) => {
    const desktops = STANDARD_VIEWPORT_SPECS.filter((s) => !s.hasTouch);
    const results = await withViewportContext(browser, desktops[0], async (page) => {
        await page.setContent("<p>x</p>");
        return atAllViewports(page, measure, desktops);
    });
    expect(results.map((r) => [r.result.width, r.result.height])).toEqual(desktops.map((s) => [s.width, s.height]));
    const report = formatViewportReport(results, (r) => `${r.width}`);
    expect(report.split("\n")[0]).toBe("--- 1024px (d1024 1024x768, dpr 1) ---");
});
