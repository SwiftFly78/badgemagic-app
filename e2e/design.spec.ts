import { create, expect, savedDesigns, test } from "./app";

const message = (number: number) => ({ name: `Message ${number}`, exact: true });

test("keeps the design after a reload", async ({ page }) => {
  await create(page, "Hello");
  await page.getByText("Two lines").click();
  await page.getByText("Curtain").click();
  await expect.poll(async () => (await savedDesigns(page))[0]?.messages[0]?.mode).toBe("picture");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hello");
  await expect(page.getByRole("switch", { name: /Two lines/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Curtain" })).toBeChecked();
});

test("undoes and redoes changes", async ({ page }) => {
  await create(page, "One");
  const field = page.getByRole("textbox", { name: "Text" });
  await field.fill("Two");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Two");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(field).toHaveText("One");
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(field).toHaveText("Two");
});

test("copies, moves and deletes messages", async ({ page }) => {
  await create(page, "First");
  const menu = page.getByRole("button", { name: /^More: Message/ });
  await page.getByRole("button", { name: "Add message" }).click();
  await page.getByRole("textbox", { name: "Text" }).fill("Second");
  await menu.click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(page.getByRole("button", message(3))).toHaveAttribute("aria-current", "true");

  const texts = async () => (await savedDesigns(page))[0]?.messages.map(({ text }) => text);
  await expect.poll(texts).toEqual(["First", "Second", "Second"]);
  await menu.click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect.poll(texts).toEqual(["First", "Second"]);
  await page.getByRole("button", { name: "Undo" }).last().click();
  await expect.poll(texts).toEqual(["First", "Second", "Second"]);

  await page.getByRole("button", message(1)).click();
  await menu.click();
  await page.getByRole("menuitem", { name: "Move right" }).click();
  await expect.poll(texts).toEqual(["Second", "First", "Second"]);
});

test("moves messages with the mouse", async ({ page }) => {
  await create(page, "First");
  await page.getByRole("button", { name: "Add message" }).click();
  await page.getByRole("textbox", { name: "Text" }).fill("Second");
  const from = (await page.getByRole("button", message(2)).boundingBox())!;
  const to = (await page.getByRole("button", message(1)).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.move(to.x + 4, to.y + to.height / 2, { steps: 3 });
  await page.mouse.up();
  await expect
    .poll(async () => (await savedDesigns(page))[0]?.messages.map(({ text }) => text))
    .toEqual(["Second", "First"]);
});

test("takes a message into another design", async ({ page }) => {
  await create(page, "Take me along");
  await page.getByRole("button", { name: /^More: Message/ }).click();
  await page.getByRole("menuitem", { name: "Copy" }).click();
  await expect(page.getByText("Message copied")).toBeVisible();
  await page.goto("/#/new");
  await page.getByRole("button", { name: /^More: Message/ }).click();
  await page.getByRole("menuitem", { name: "Paste" }).click();
  await expect
    .poll(async () => (await savedDesigns(page))[0]?.messages.map(({ text }) => text))
    .toContain("Take me along");
});

test("puts cliparts between the letters", async ({ page }) => {
  await create(page, "I");
  await page.getByRole("button", { name: "Insert clipart" }).click();
  await page.getByRole("searchbox", { name: "Search cliparts" }).fill("heart");
  await page.getByRole("button", { name: "Heart", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.keyboard.type(" NY");
  await expect
    .poll(async () => (await savedDesigns(page))[0]?.messages[0]?.text)
    .toBe("I\uFFFC NY");
});

test("brings back a deleted design", async ({ page }) => {
  await create(page, "Keep me");
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "More: Keep me" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByRole("link", { name: /Keep me/ })).toBeHidden();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("link", { name: /Keep me/ })).toBeVisible();
});
