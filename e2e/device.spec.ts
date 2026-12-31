import { badgeState, expect, test } from "./app";

// WebKit would load the real firmware past the replaced one.
test.use({ serviceWorkers: "block" });

test.describe("the settings of the badge", () => {
  test.use({ fake: { firmware: "open", battery: 63, name: "Lena", version: "v0.2" } });

  test("shows the battery and changes the badge", async ({ page }) => {
    await page.goto("/#/device");
    await page.getByRole("button", { name: "Connect" }).click();
    await expect(page.getByText("Battery 63%")).toBeVisible();
    await page.getByText("50%", { exact: true }).click();
    const setAndSave = [[8, 1, 1], [6]];
    await expect.poll(() => badgeState(page, "commands")).toEqual(setAndSave);
    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByRole("button", { name: "Connect" })).toBeVisible();
  });
});

/** A file that looks like a firmware for a place in the memory of the badge. */
function firmware(start: number, connector = "BM1144-C"): Buffer {
  const bytes = Buffer.alloc(40 * 1024, 7);
  bytes.writeUInt32LE(start, 4);
  bytes.write("LED Badge Magic", 1000, "utf16le");
  bytes.write(`${connector} fw: v`, 2000, "utf16le");
  bytes.write("v0.3", 3000, "latin1");
  return bytes;
}
const SLOT_B = 0x1000 + 216 * 1024;

test.describe("the wireless update", () => {
  test.use({ fake: { firmware: "slots", version: "v0.2", runningSlot: 1 } });

  test("writes the new firmware into the other half", async ({ page }) => {
    const image = firmware(SLOT_B);
    await page.route("**/slotB/*.bin", (route) => route.fulfill({ body: image }));
    await page.goto("/#/device");
    await page.getByRole("button", { name: "Connect" }).click();
    await page.getByRole("button", { name: "Update wirelessly" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("keeps its current firmware");
    await dialog.getByRole("button", { name: "Continue" }).click();
    await expect(dialog).toContainText("The firmware is installed", { timeout: 15_000 });
    expect(await badgeState(page, "startedSlot")).toBe("B");
    const { B } = await badgeState(page, "slots");
    expect(Buffer.from(B.slice(0, image.length)).equals(image)).toBe(true);
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("button", { name: "Connect" })).toBeVisible();
  });

  test("explains when the firmware cannot be loaded", async ({ page }) => {
    await page.route("**/slotB/*.bin", (route) => route.fulfill({ body: firmware(0) }));
    await page.goto("/#/device");
    await page.getByRole("button", { name: "Connect" }).click();
    await page.getByRole("button", { name: "Update wirelessly" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("This firmware does not fit")).toBeVisible();
    expect(await badgeState(page, "updateCommands")).not.toContainEqual([0x83]);
  });
});

test.describe("the installation with a cable", () => {
  test.use({ fake: { firmware: "original" } });

  test("asks for consent, writes and checks", async ({ page }) => {
    const image = firmware(0, "BM1144");
    await page.route("**/micro-b-4key/*.bin", (route) => route.fulfill({ body: image }));
    await page.goto("/#/device");
    await page.getByRole("button", { name: "Install with a cable" }).click();
    const next = page.getByRole("button", { name: "Continue" });
    await expect(next).toBeDisabled();
    await page.getByLabel("I have checked that and want to go on").check();
    await page.getByText("Micro USB").click();
    await page.getByText("4 buttons").click();
    await next.click();
    await page.getByRole("button", { name: "Choose badge" }).click();
    await expect(page.getByText("The firmware is installed")).toBeVisible({ timeout: 15_000 });
    expect(await badgeState(page, "restarted")).toBe(true);
    const written: number[] = await badgeState(page, "flash");
    expect(Buffer.from(written.slice(0, image.length)).equals(image)).toBe(true);
  });
});

test.describe("another chip", () => {
  test.use({ fake: { firmware: "original", chip: [0x91, 0x16] } });

  test("is never written to", async ({ page }) => {
    await page.route("**/*.bin", (route) => route.fulfill({ body: firmware(0) }));
    await page.goto("/#/device");
    await page.getByRole("button", { name: "Install with a cable" }).click();
    await page.getByLabel("I have checked that and want to go on").check();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Choose badge" }).click();
    await expect(page.getByText("This is a different kind of device")).toBeVisible();
    const written: number[] = await badgeState(page, "flash");
    expect(written.every((byte) => byte === 1)).toBe(true);
  });
});
