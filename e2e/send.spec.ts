import { toRows, trimSides } from "~/core/bitmap";
import { fromSegments } from "~/core/encode";
import { layoutText } from "~/core/text";
import { badgeState, create, expect, test } from "./app";

const send = "Send to badge";

function expected(text: string): string[] {
  const { pages } = layoutText({ text, inlays: [], font: "bold", twoLines: false }, false);
  return toRows(trimSides(pages[0]!));
}

function received(upload: number[]): string[] {
  return toRows(trimSides(fromSegments(Uint8Array.from(upload.slice(64)))));
}

test.describe("with the original firmware", () => {
  test.use({ fake: { firmware: "original" } });

  test("sends a design by Bluetooth, the second time without a question", async ({ page }) => {
    await create(page, "Hi 42");
    await page.getByRole("button", { name: send }).click();
    await page.getByRole("button", { name: "Choose badge" }).click();
    await expect(page.getByText("Your badge has it")).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();

    const [upload] = await badgeState(page, "uploads");
    expect(String.fromCharCode(...upload.slice(0, 4))).toBe("wang");
    expect(received(upload)).toEqual(expected("Hi 42"));

    await page.getByRole("button", { name: send }).click();
    await expect(page.getByText("Your badge has it")).toBeVisible();
    expect(await badgeState(page, "uploads")).toHaveLength(2);
  });

  test("sends over a USB cable", async ({ page }) => {
    await create(page, "Cable");
    await page.getByRole("button", { name: send }).click();
    await page.getByText("USB cable").click();
    await expect(page.getByText("Your badge has it")).toBeVisible();
    const [upload] = await badgeState(page, "uploads");
    expect(received(upload)).toEqual(expected("Cable"));
  });
});

test.describe("when the connection breaks", () => {
  test.use({ fake: { firmware: "open", breaksAfter: 6 } });

  test("explains it and sends again", async ({ page }) => {
    await create(page, "A longer text that needs some packets");
    await page.getByRole("button", { name: send }).click();
    await page.getByRole("button", { name: "Choose badge" }).click();
    await expect(page.getByText("The connection was lost")).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("Your badge has it")).toBeVisible();
    expect(await badgeState(page, "uploads")).toHaveLength(1);
  });
});

test.describe("with a PIN", () => {
  test.use({ fake: { firmware: "open", pin: "4821" } });

  test("asks until the PIN is right", async ({ page }) => {
    await create(page, "Secret");
    await page.getByRole("button", { name: send }).click();
    await page.getByRole("button", { name: "Choose badge" }).click();
    await page.getByLabel("PIN").fill("1111");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("That was not the right PIN.")).toBeVisible();
    await page.getByLabel("PIN").fill("4821");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Your badge has it")).toBeVisible();
    expect(await badgeState(page, "uploads")).toHaveLength(1);
  });
});

test("explains how to allow Bluetooth on Linux", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium has this setting");
  await page.addInitScript(() => {
    const userAgent = "Mozilla/5.0 (X11; Linux x86_64) Chrome/150.0.0.0 Safari/537.36";
    Object.defineProperty(navigator, "userAgent", { value: userAgent });
  });
  await create(page, "Hello");
  await page.getByRole("button", { name: send }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("This browser cannot talk to a badge")).toBeVisible();
  await expect(dialog.getByText("chrome://flags/#enable-web-bluetooth")).toBeVisible();
});

test.describe("with a badge that never answers", () => {
  test.use({ fake: { sleepy: 1000 } });

  for (const [system, name] of [
    ["X11; Linux x86_64", "Linux"],
    ["Windows NT 10.0; Win64; x64", "Windows"],
  ] as const)
    test(`${name === "Linux" ? "offers" : "does not offer"} the script on ${name}`, async ({
      page,
    }) => {
      await page.addInitScript((value) => {
        Object.defineProperty(navigator, "userAgent", { value });
      }, `Mozilla/5.0 (${system}) Chrome/150.0.0.0 Safari/537.36`);
      await page.clock.install();
      await create(page, "Hello");
      await page.getByRole("button", { name: send }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("button", { name: "Choose badge" }).click();
      const script = dialog.getByText("python3 linux-bluetooth.py");
      await expect(dialog.getByRole("status")).toBeVisible();
      await expect(script).toHaveCount(0);
      await page.clock.runFor(21_000);
      await expect(dialog.getByRole("status")).toBeVisible();
      await expect(script).toHaveCount(name === "Linux" ? 1 : 0);
      await page.clock.runFor(41_000);
      await expect(dialog.getByText("The badge does not answer")).toBeVisible();
      await expect(script).toHaveCount(name === "Linux" ? 1 : 0);
    });
});

test.describe("on an iPhone", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1" });

  test("names a browser that can send and takes the design along", async ({ page }) => {
    await create(page, "Hello");
    await page.getByRole("button", { name: send }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("link", { name: "bluefy.app" })).toBeVisible();
    await expect(dialog.getByText("This link takes your design along")).toBeVisible();
  });
});
