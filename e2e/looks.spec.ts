import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { create, expect, openEditor, test } from "./app";

const views: Record<string, (page: Page) => Promise<unknown>> = {
  welcome: (page) => page.goto("/"),
  designs: async (page) => {
    await create(page, "Hello");
    await page.goto("/#/");
    await page.getByRole("button", { name: "New design" }).click();
    await page.goto("/#/");
  },
  text: (page) => create(page, "Hello"),
  animation: async (page) => {
    await create(page, "Hello");
    await page.getByText("Animation", { exact: true }).click();
    await page.getByRole("button", { name: "Fireworks" }).click();
  },
  editor: async (page) => {
    await openEditor(page);
    await page.getByText("Shapes", { exact: true }).click();
  },
  shortcuts: async (page) => {
    await page.goto("/#/settings");
    await page.getByRole("button", { name: "Show" }).click();
  },
  cliparts: (page) => page.goto("/#/cliparts"),
  badge: (page) => page.goto("/#/device"),
  settings: (page) => page.goto("/#/settings"),
  share: async (page) => {
    await create(page, "Hello");
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Share" }).click();
    await expect(page.getByRole("img", { name: /QR code/ })).toBeVisible();
  },
  import: async (page) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Import" }).click();
  },
  send: async (page) => {
    await create(page, "Hello");
    await page.getByRole("button", { name: "Send to badge" }).click();
  },
};

for (const colorScheme of ["light", "dark"] as const)
  test.describe(colorScheme, () => {
    test.use({ colorScheme, reducedMotion: "reduce", fake: { firmware: "open" } });

    for (const [name, open] of Object.entries(views))
      test(`${name} is accessible`, async ({ page }) => {
        await open(page);
        await expect(page.getByRole("heading").first()).toBeVisible();
        const { violations } = await new AxeBuilder({ page }).analyze();
        const found = violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map(({ target, failureSummary }) => `${target} ${failureSummary}`),
        }));
        expect(found).toEqual([]);
      });
  });
