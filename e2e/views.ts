import type { Page } from "@playwright/test";
import { create, expect, openEditor } from "./app";

/** Everything there is to see, for the tests that look at all of it. */
export const views: Record<string, (page: Page) => Promise<unknown>> = {
  welcome: (page) => page.goto("/"),
  designs: async (page) => {
    await create(page, "Hello");
    await page.goto("/#/");
    await page.getByRole("button", { name: "New design" }).click();
    await page.goto("/#/");
  },
  text: (page) => create(page, "Hello"),
  "many messages": async (page) => {
    await create(page, "Hello");
    for (let i = 0; i < 7; i++) await page.getByRole("button", { name: "Add message" }).click();
    await expect(page.getByRole("button", { name: /^Message 8/ })).toBeVisible();
  },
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
