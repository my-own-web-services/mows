import { defineConfig, devices } from "@playwright/test";

// Self-tests of this package. Every test builds its fixture with
// `page.setContent()`, so no web server and no port are needed.
//
// Reproducible run: `pnpm test:docker` (official Playwright image whose
// browsers match the pinned @playwright/test). On NixOS the Playwright-bundled
// browsers lack their shared libraries; for a host run point at a system
// Chromium instead:
//   PLAYWRIGHT_CHROMIUM_PATH=$(which chromium) pnpm test
const systemChromium = process.env.PLAYWRIGHT_CHROMIUM_PATH;

export default defineConfig({
    testDir: "./tests",
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: 0,
    reporter: process.env.CI ? "github" : "list",
    projects: [
        {
            name: "chromium",
            use: {
                ...devices["Desktop Chrome"],
                ...(systemChromium ? { launchOptions: { executablePath: systemChromium } } : {}),
            },
        },
    ],
});
