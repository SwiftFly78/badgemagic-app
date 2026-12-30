import { readFile } from "node:fs/promises";
import type { Browser, Page } from "@playwright/test";
import { create, expect, savedDesigns, test } from "./app";

/** The app of somebody else. */
async function elsewhere(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

async function openShare(page: Page, text: string): Promise<void> {
  await create(page, text);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Share" }).click();
}

async function choose(page: Page, name: string, buffer: Buffer, mimeType: string): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Import" }).click();
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose files" }).click();
  await (await choosing).setFiles({ name, mimeType, buffer });
}

const textsOf = async (page: Page) =>
  (await savedDesigns(page)).map(({ messages }) => messages.map(({ text }) => text));

test("opens a link in another browser", async ({ page, browser }) => {
  // Not every browser lets a test read the clipboard.
  let link = "";
  await page.exposeFunction("keepLink", (text: string) => {
    link = text;
  });
  await page.addInitScript("navigator.clipboard.writeText = async (text) => keepLink(text)");
  await openShare(page, "For you ❤");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied")).toBeVisible();

  const other = await elsewhere(browser);
  await other.goto(link);
  await other.getByRole("button", { name: "Add to my designs" }).click();
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("For you ❤");
  await expect.poll(() => textsOf(other)).toEqual([["For you ❤"]]);
});

test("explains a damaged link", async ({ page }) => {
  await page.goto("/#/import/x123");
  await expect(page.getByRole("dialog", { name: "This link is damaged" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).last().click();
  await expect(page.getByRole("textbox")).toBeVisible();
});

test("reads the QR code from a photo", async ({ page, browser }) => {
  await openShare(page, "From a poster");
  const code = page.getByRole("img", { name: "QR code with a link to this design" });
  const photo = await code.screenshot();
  const other = await elsewhere(browser);
  await choose(other, "photo.png", photo, "image/png");
  await expect.poll(() => textsOf(other)).toEqual([["From a poster"]]);
});

test("saves files that can be opened again", async ({ page, browser }) => {
  await openShare(page, "On a disk");
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save as file" }).click();
  const file = await saving;
  expect(file.suggestedFilename()).toMatch(/^On[ _]a[ _]disk\.json$/);
  const content = await readFile(await file.path());

  const other = await elsewhere(browser);
  await choose(other, "On a disk.json", content, "application/json");
  await expect.poll(() => textsOf(other)).toEqual([["On a disk"]]);
  await choose(other, "On a disk.json", content, "application/json");
  await expect(other.getByText("You already have all of this.")).toBeVisible();
});

test("saves an animated picture", async ({ page }) => {
  await openShare(page, "Look");
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save as GIF" }).click();
  const file = await saving;
  expect(file.suggestedFilename()).toBe("Look.gif");
  const bytes = await readFile(await file.path());
  expect(bytes.toString("latin1", 0, 6)).toBe("GIF89a");
});

test("reads files of the older apps", async ({ page }) => {
  const message = {
    text: ["00c6c6c6c6fec6c6c6c600", "00636300e763636363f700", "00183c3c3c181800189800"],
    flash: false,
    marquee: true,
    speed: "0x40",
    mode: "0x00",
  };
  const file = Buffer.from(JSON.stringify({ messages: [message] }));
  await choose(page, "Hi there.json", file, "application/json");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hi there");
  const border = page.getByRole("button", { name: "Running border" });
  await expect(border).toHaveAttribute("aria-pressed", "true");
});

test("says which files it cannot read", async ({ page }) => {
  await choose(page, "notes.json", Buffer.from("{}"), "application/json");
  await expect(page.getByText("notes.json could not be read.")).toBeVisible();
});

test("keeps everything in a backup", async ({ page, browser }) => {
  await create(page, "One");
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "New design" }).click();
  await page.getByRole("textbox", { name: "Text" }).fill("Two");
  await expect.poll(() => textsOf(page)).toEqual([["Two"], ["One"]]);
  await page.goto("/#/settings");
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save backup" }).click();
  const backup = await readFile(await (await saving).path());

  const other = await elsewhere(browser);
  await other.goto("/#/settings");
  const choosing = other.waitForEvent("filechooser");
  await other.getByRole("button", { name: "Restore backup" }).click();
  await (await choosing).setFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: backup,
  });
  await expect(other.getByRole("link", { name: /One/ })).toBeVisible();
  await expect(other.getByRole("link", { name: /Two/ })).toBeVisible();
});

test("takes what is dropped or pasted on the page", async ({ page }) => {
  await create(page, "Start");
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "Dropped");
    document.body.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true }));
  });
  await expect.poll(() => textsOf(page)).toEqual([["Start", "Dropped"]]);
  await page.evaluate(() => navigator.clipboard.writeText("Pasted"));
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press("Control+v");
  await expect.poll(() => textsOf(page)).toEqual([["Start", "Dropped", "Pasted"]]);
});
