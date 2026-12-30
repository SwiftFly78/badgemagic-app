import type { Page } from "@playwright/test";
import { create, expect, savedDesigns, test } from "./app";

const waitForWorker = (page: Page) =>
  page.waitForFunction(() => !!navigator.serviceWorker.controller);

test("works without a network", async ({ page, context }) => {
  await create(page, "Offline");
  await waitForWorker(page);
  await expect.poll(async () => (await savedDesigns(page)).length).toBe(1);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Offline");
  await page.getByRole("button", { name: "Insert clipart" }).click();
  await expect(page.getByRole("button", { name: "Heart", exact: true })).toBeVisible();
  await page.goto("/#/settings");
  await page.getByLabel("Language").selectOption("hi");
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
});

test("shows its licenses without a network", async ({ page, context }) => {
  await page.goto("/");
  await waitForWorker(page);
  await context.setOffline(true);
  await page.reload();
  await page.goto("/#/settings");
  await page.getByRole("link", { name: "Licenses" }).click();
  for (const text of ["GNU AFFERO GENERAL PUBLIC LICENSE", "Apache License", "react-dom"])
    await expect(page.locator("body")).toContainText(text);
});

test("takes texts from other apps", async ({ page }) => {
  await page.goto("/");
  await waitForWorker(page);
  await page.evaluate(() => {
    const form = Object.assign(document.createElement("form"), {
      method: "post",
      enctype: "multipart/form-data",
      action: "./share",
    });
    form.innerHTML = '<input name="text" value="Sent by a chat">';
    document.body.append(form);
    form.submit();
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sent by a chat");
});

test("remembers colors and language", async ({ page }) => {
  await page.goto("/#/settings");
  await page.getByText("Dark", { exact: true }).click();
  await page.getByLabel("Language").selectOption("it");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("lang", "it");
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(root).toHaveAttribute("lang", "it");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Impostazioni");
});

test.describe("in a German browser", () => {
  test.use({ locale: "de-DE" });

  test("speaks German", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Schild");
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
  });
});

test("finds the way back from an unknown address", async ({ page }) => {
  await page.goto("/#/design/unknown");
  await expect(page.getByText("This design is gone")).toBeVisible();
  await page.goto("/#/nowhere/at/all");
  await expect(page.getByRole("textbox")).toBeVisible();
});
