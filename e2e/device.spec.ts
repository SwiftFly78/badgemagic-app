import { badgeState, expect, test } from "./app";

test.describe("the settings of the badge", () => {
  test.use({ fake: { firmware: "open", battery: 63, name: "Lena", version: "v0.2" } });

  test("shows the battery and changes the badge", async ({ page }) => {
    await page.goto("/#/device");
    await page.getByRole("button", { name: "Connect" }).click();
    await expect(page.getByText("Battery 63%")).toBeVisible();
    await page.getByText("50%", { exact: true }).click();
    await expect.poll(() => badgeState(page, "commands")).toHaveLength(1);
    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByRole("button", { name: "Connect" })).toBeVisible();
  });
});

test.describe("the wireless update", () => {
  test.use({ fake: { firmware: "slots", version: "v0.2", runningSlot: 1 } });

  test("writes the new firmware into the other half", async ({ page }) => {
    const firmware = Buffer.alloc(9000, 7);
    await page.route("**/*.bin", (route) => route.fulfill({ body: firmware }));
    await page.goto("/#/device");
    await page.getByRole("button", { name: "Connect" }).click();
    await page.getByRole("button", { name: "Update wirelessly" }).click();
    await expect(page.getByRole("dialog")).toContainText("keeps its current firmware");
  });
});
