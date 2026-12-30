import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const PORT = 4199;
const browser = process.env.CHROMIUM_PATH ?? "/usr/bin/chromium";
const ci = !!process.env.CI;
/** Firefox and WebKit are optional: `pnpm exec playwright install firefox webkit`. */
const everywhere = process.env.BROWSERS === "all";
const other = {
  viewport: { width: 1280, height: 800 },
  permissions: [],
  launchOptions: {},
};

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: ci ? "100%" : 8,
  timeout: 20_000,
  expect: { timeout: 5000 },
  reporter: ci ? [["github"], ["html", { open: "never" }]] : "line",
  use: {
    baseURL: `http://localhost:${PORT}/`,
    locale: "en-US",
    actionTimeout: 5000,
    trace: "retain-on-failure",
    permissions: ["clipboard-read", "clipboard-write"],
    launchOptions: existsSync(browser) ? { executablePath: browser } : {},
  },
  webServer: {
    command: `pnpm exec vite build --logLevel warn && pnpm exec vite preview --port ${PORT} --strictPort`,
    port: PORT,
  },
  projects: [
    {
      name: "desktop",
      testIgnore: "**/*.phone.spec.ts",
      use: { viewport: { width: 1280, height: 800 } },
    },
    {
      name: "phone",
      testMatch: ["**/*.phone.spec.ts", "**/looks.spec.ts"],
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
    ...(everywhere
      ? [
          ...(["firefox", "webkit"] as const).map((browserName) => ({
            name: browserName,
            testIgnore: "**/*.phone.spec.ts",
            use: { ...other, browserName },
          })),
          {
            name: "iphone",
            testMatch: ["**/narrow.phone.spec.ts", "**/looks.spec.ts"],
            use: { ...other, ...devices["iPhone 15"], browserName: "webkit" as const },
          },
        ]
      : []),
  ],
});
