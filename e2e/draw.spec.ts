import {
  drag,
  expect,
  expectPicture,
  openEditor,
  picture,
  savedDesigns,
  spotOf,
  test,
} from "./app";

const count = (rows: string[]) => rows.join("").replaceAll(".", "").length;

test("draws, erases and undoes", async ({ page }) => {
  await openEditor(page);
  await drag(page, [5, 5], [9, 5]);
  await expectPicture(page, picture({ 5: ".....#####" }));
  await drag(page, [8, 5], [9, 5]);
  await expectPicture(page, picture({ 5: ".....###" }));
  await page.keyboard.press("Control+z");
  await expectPicture(page, picture({ 5: ".....#####" }));
  await page.keyboard.press("Control+Shift+z");
  await expectPicture(page, picture({ 5: ".....###" }));
});

test("copies a part, moves it and takes it into another design", async ({ page }) => {
  await openEditor(page);
  await drag(page, [2, 2], [4, 2]);
  await page.keyboard.press("a");
  await drag(page, [2, 2], [4, 3]);
  await page.keyboard.press("Control+c");
  await expect(page.getByText("Picture copied")).toBeVisible();
  await page.keyboard.press("Control+d");
  await page.getByRole("application").focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expectPicture(page, picture({ 2: "..###", 6: "......###" }));

  await openEditor(page);
  await page.keyboard.press("Control+v");
  await page.keyboard.press("Escape");
  await expectPicture(page, count, 3);
});

test("cuts, pastes and deletes", async ({ page }) => {
  await openEditor(page);
  await drag(page, [2, 2], [6, 2]);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+x");
  await expectPicture(page, count, 0);
  await page.keyboard.press("Control+v");
  await expectPicture(page, count, 5);
  await page.keyboard.press("Delete");
  await expectPicture(page, count, 0);
});

test("draws shapes and fills them", async ({ page }) => {
  await openEditor(page);
  await page.getByRole("button", { name: "Shapes" }).click();
  await page.getByRole("button", { name: "Rectangle" }).click();
  await drag(page, [1, 1], [5, 4]);
  await expectPicture(page, picture({ 1: ".#####", 2: ".#...#", 3: ".#...#", 4: ".#####" }));
  await page.getByRole("button", { name: "Fill", exact: true }).click();
  const { x, y } = await spotOf(page, 3, 2);
  await page.mouse.click(x, y);
  await expectPicture(page, count, 20);
});

test("writes text into the drawing", async ({ page }) => {
  await openEditor(page);
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByRole("textbox").fill("Hi");
  await page.getByRole("button", { name: "Done" }).click();
  await expectPicture(page, (rows) => count(rows) > 20, true);
});

test("mirrors, flips and inverts", async ({ page }) => {
  await openEditor(page);
  await drag(page, [0, 0], [2, 0]);
  await page.keyboard.press("a");
  await page.getByRole("button", { name: "Mirror" }).click();
  await page.getByRole("button", { name: "Flip" }).click();
  await expectPicture(page, picture({ 10: `${".".repeat(41)}###` }));
  await page.getByRole("button", { name: "Invert" }).click();
  await expectPicture(page, count, 44 * 11 - 3);
});

test("works with the keyboard alone", async ({ page }) => {
  await openEditor(page);
  await page.getByRole("application").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await expect(page.getByText("Column 1, row 2, on")).toBeAttached();
  await page.keyboard.press("s");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  for (const key of ["ArrowRight", "ArrowRight", "ArrowDown", "ArrowDown"])
    await page.keyboard.press(key);
  await page.keyboard.press("Space");
  await expectPicture(page, picture({ 1: "#", 3: "###", 4: "#.#", 5: "###" }));
});

test("scrolls through wide drawings and saves parts as clipart", async ({ page }) => {
  await openEditor(page);
  await page.getByRole("button", { name: "44 × 11" }).click();
  await page.getByRole("spinbutton", { name: "Width" }).fill("90");
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "90 × 11" })).toBeVisible();
  await drag(page, [3, 3], [5, 3], 90);
  await page.keyboard.press("Control+a");
  await page.getByRole("button", { name: "As clipart" }).click();
  await expect(page.getByText("Saved to your cliparts")).toBeVisible();
  await page.goto("/#/cliparts");
  await expect(page.getByRole("heading", { name: "My cliparts" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Unnamed" })).toBeVisible();
});

test("makes an animation", async ({ page }) => {
  await page.goto("/#/new");
  await page.getByText("Animation", { exact: true }).click();
  await page.getByRole("button", { name: "Draw your own" }).click();
  await drag(page, [1, 1], [3, 1]);
  await page.getByRole("button", { name: "Duplicate frame" }).click();
  await drag(page, [1, 3], [3, 3]);
  const frames = async () => (await savedDesigns(page))[0]?.messages[0]?.pictures.map(count);
  await expect.poll(frames).toEqual([3, 6]);
  await page.getByRole("button", { name: "Frame 1", exact: true }).click();
  await page.getByRole("button", { name: /^More: Frame 1/ }).click();
  await page.getByRole("menuitem", { name: "Move right" }).click();
  await expect.poll(frames).toEqual([6, 3]);
  await page.getByRole("button", { name: /^More: Frame/ }).click();
  await page.getByRole("menuitem", { name: "Delete frame" }).click();
  await expect.poll(frames).toEqual([6]);
});

test("imports a picture from the clipboard", async ({ page }) => {
  await openEditor(page);
  await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(200, 200);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 200, 200);
    context.fillStyle = "#000";
    context.fillRect(50, 50, 100, 100);
    const image = await canvas.convertToBlob({ type: "image/png" });
    await navigator.clipboard.write([new ClipboardItem({ "image/png": image })]);
  });
  await page.keyboard.press("Control+v");
  await expect(page.getByRole("dialog", { name: "Import picture" })).toBeVisible();
  await page.getByRole("button", { name: "Use picture" }).click();
  await expectPicture(page, (rows) => count(rows) > 10, true);
});
