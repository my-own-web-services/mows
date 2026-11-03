import { expect, test, type Page } from "@playwright/test";
import {
    findOverflowingElements,
    findPageOverflow,
    formatPageOverflowReport,
    fullCheck,
    fullCheckBothThemes,
} from "../src/index.js";

const WIDTH = 400;

test.use({ viewport: { width: WIDTH, height: 600 } });

const load = (page: Page, body: string, css = "") =>
    page.setContent(`<!doctype html><html lang="en"><head><title>x</title><style>
        html, body { margin: 0; padding: 0; }
        .box { height: 20px; background: #888; }
        ${css}
    </style></head><body>${body}</body></html>`);

const elementSelectors = async (page: Page, options?: { tolerance?: number }) =>
    (await findPageOverflow(page, options)).filter((i) => i.kind === "element").map((i) => i.selector);

test("a page that fits has no issues", async ({ page }) => {
    await load(page, `<main><div class="box" style="width:100%"></div><p>text</p></main>`);
    expect(await findPageOverflow(page)).toEqual([]);
});

test("a too-wide element is reported, and the document scrolling sideways too", async ({ page }) => {
    await load(page, `<main><div id="wide" class="box" style="width:${WIDTH + 200}px"></div></main>`);
    const issues = await findPageOverflow(page);
    expect(issues[0]).toMatchObject({ kind: "document", clientWidth: WIDTH, scrollWidth: WIDTH + 200 });
    expect(issues.filter((i) => i.kind === "element").map((i) => [i.selector, i.left, i.right])).toEqual([
        ["#wide", 0, WIDTH + 200],
    ]);
    expect(formatPageOverflowReport(issues)).toBe(
        `[page] document scrolls sideways — scrollWidth ${WIDTH + 200} > clientWidth ${WIDTH}\n` +
            `[page] #wide (div) spans 0..${WIDTH + 200}, viewport 0..${WIDTH}`
    );
});

test("finds what the per-element sweep cannot: a fixed bar sticking out of the viewport", async ({ page }) => {
    // Fixed boxes never add scrollable overflow to their ancestors, so no
    // element's scrollWidth exceeds its clientWidth and the document does not
    // scroll — yet the bar's right part is cut off on screen.
    await load(
        page,
        `<main><p>text</p><div id="bar" class="box" style="position:fixed;left:0;bottom:0;width:${WIDTH + 40}px"></div></main>`
    );
    expect(await findOverflowingElements(page)).toEqual([]);
    expect(await findPageOverflow(page)).toEqual([
        expect.objectContaining({ kind: "element", selector: "#bar", left: 0, right: WIDTH + 40 }),
    ]);
});

test("an absolutely positioned badge sticking out is reported", async ({ page }) => {
    await load(
        page,
        `<main><div style="position:relative;width:100%"><span id="badge" class="box"
            style="position:absolute;right:-40px;top:0;width:60px;display:block"></span></div></main>`
    );
    expect(await elementSelectors(page)).toEqual(["#badge"]);
});

test("an element clipped by a fitting overflow ancestor is not reported", async ({ page }) => {
    await load(
        page,
        `<main><div style="overflow:hidden;position:relative;width:100%">
            <div id="inner" class="box" style="width:${WIDTH * 2}px"></div>
            <span class="box" style="position:absolute;right:-40px;top:0;width:60px;display:block"></span>
        </div></main>`
    );
    expect(await findPageOverflow(page)).toEqual([]);
});

test("overflow:clip clips like overflow:hidden", async ({ page }) => {
    await load(page, `<main><div style="overflow-x:clip"><div class="box" style="width:${WIDTH * 2}px"></div></div></main>`);
    expect(await findPageOverflow(page)).toEqual([]);
});

test("an absolute child escapes a static overflow:hidden parent (not its containing block)", async ({ page }) => {
    await load(
        page,
        `<main><div style="overflow:hidden;width:100%;height:40px">
            <span id="escapes" class="box" style="position:absolute;left:${WIDTH - 20}px;top:0;width:60px;display:block"></span>
        </div></main>`
    );
    expect(await elementSelectors(page)).toEqual(["#escapes"]);
});

test("a fixed element escapes overflow ancestors unless one establishes its containing block", async ({ page }) => {
    await load(
        page,
        `<main>
            <div style="overflow:hidden;position:relative;height:40px">
                <span id="fixed" class="box" style="position:fixed;left:${WIDTH - 20}px;top:0;width:60px;display:block"></span>
            </div>
            <div style="overflow:hidden;transform:translateZ(0);height:40px">
                <span id="contained" class="box" style="position:fixed;left:${WIDTH - 20}px;top:50px;width:60px;display:block"></span>
            </div>
        </main>`
    );
    expect(await elementSelectors(page)).toEqual(["#fixed"]);
});

test("content off the left edge is reported", async ({ page }) => {
    await load(page, `<main><div id="left" class="box" style="margin-left:-30px;width:100px"></div></main>`);
    expect(await elementSelectors(page)).toEqual(["#left"]);
});

test("visually hidden content is recognised by computed clip / clip-path, not by class", async ({ page }) => {
    await load(
        page,
        `<main>
            <span class="anything" style="position:absolute;left:${WIDTH - 1}px;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap">
                <span>a long screen reader text that is much wider than the viewport itself</span></span>
            <span style="position:absolute;left:${WIDTH - 1}px;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap">
                a long screen reader text that is much wider than the viewport itself</span>
            <span id="sr-only-by-name-only" class="sr-only box" style="position:absolute;left:${WIDTH - 10}px;width:50px;display:block"></span>
        </main>`
    );
    // Only the element that merely CALLS itself sr-only is reported.
    expect(await elementSelectors(page)).toEqual(["#sr-only-by-name-only"]);
});

test("hidden and empty boxes are not reported", async ({ page }) => {
    await load(
        page,
        `<main>
            <div class="box" style="display:none;width:${WIDTH * 2}px"></div>
            <div class="box" style="visibility:hidden;width:${WIDTH * 2}px"></div>
            <div style="width:${WIDTH * 2}px;height:0"></div>
        </main>`,
        "html { overflow-x: hidden; }"
    );
    expect(await elementSelectors(page)).toEqual([]);
});

test("the tolerance absorbs sub-pixel edges", async ({ page }) => {
    await load(page, `<main><div id="edge" class="box" style="position:absolute;left:0;width:${WIDTH + 3}px"></div></main>`);
    expect(await elementSelectors(page)).toEqual(["#edge"]);
    expect(await elementSelectors(page, { tolerance: 5 })).toEqual([]);
});

test("measures against the unscrolled viewport", async ({ page }) => {
    await load(page, `<main><div class="box" style="width:${WIDTH * 3}px"></div><div id="fits" class="box" style="width:100px"></div></main>`);
    await page.evaluate(() => window.scrollTo(300, 0));
    const issues = await findPageOverflow(page);
    expect(issues.map((i) => i.selector)).not.toContain("#fits");
});

test("fullCheck / fullCheckBothThemes include the page-level rule", async ({ page }) => {
    await load(page, `<main><h1>t</h1><div id="wide" class="box" style="width:${WIDTH + 50}px"></div></main>`);
    const result = await fullCheck(page);
    expect(result.pageOverflow.map((i) => i.selector)).toEqual(["html", "#wide"]);
    const both = await fullCheckBothThemes(page);
    expect(both.light.pageOverflow).toHaveLength(2);
    expect(both.dark.pageOverflow).toHaveLength(2);
});
