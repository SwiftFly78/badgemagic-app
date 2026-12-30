import type { Page } from "@playwright/test";
import {
  create,
  expect,
  expectPicture,
  openEditor,
  picture,
  savedDesigns,
  spotOf,
  test,
} from "./app";

interface Finger {
  x: number;
  y: number;
}

async function fingers(page: Page) {
  const client = await page.context().newCDPSession(page);
  const send = (type: string) => (points: Finger[]) =>
    client.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: points.map(({ x, y }, id) => ({ x, y, id })),
    });
  return {
    down: send("touchStart"),
    move: send("touchMove"),
    up: (points: Finger[] = []) => send("touchEnd")(points),
  };
}

test("draws with one finger", async ({ page }) => {
  await openEditor(page);
  const touch = await fingers(page);
  await touch.down([await spotOf(page, 2, 3)]);
  await touch.move([await spotOf(page, 5, 3)]);
  await touch.move([await spotOf(page, 9, 3)]);
  await touch.up();
  await expectPicture(page, picture({ 3: "..########" }));
});

test("zooms and moves with two fingers without drawing", async ({ page }) => {
  await openEditor(page);
  const touch = await fingers(page);
  const a = await spotOf(page, 4, 4);
  const b = await spotOf(page, 8, 6);
  const visiblePart = () =>
    page.locator(".overview__strip > span").evaluate((part) => (part as HTMLElement).offsetWidth);
  const before = await visiblePart();
  await touch.down([a]);
  await touch.move([{ x: a.x + 30, y: a.y }]);
  await touch.down([{ x: a.x + 30, y: a.y }, b]);
  await touch.move([
    { x: a.x - 20, y: a.y - 20 },
    { x: b.x + 60, y: b.y + 60 },
  ]);
  await touch.move([
    { x: a.x - 40, y: a.y - 40 },
    { x: b.x + 90, y: b.y + 90 },
  ]);
  await touch.up([{ x: a.x - 40, y: a.y - 40 }]);
  await touch.up();
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await expect.poll(visiblePart).toBeLessThan(before * 0.7);
});

test("moves messages after a long press", async ({ page }) => {
  await create(page, "First");
  await page.getByRole("button", { name: "Add message" }).tap();
  await page.getByRole("textbox", { name: "Text" }).fill("Second");
  const middle = async (number: number) => {
    const item = page.getByRole("button", { name: `Message ${number}`, exact: true });
    const box = (await item.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const from = await middle(1);
  const to = await middle(2);
  const touch = await fingers(page);
  await touch.down([from]);
  await expect(page.locator("[data-dragged]")).toHaveCount(1);
  for (let step = 1; step <= 8; step++)
    await touch.move([{ x: from.x + ((to.x - from.x) * step) / 8, y: from.y + step }]);
  await touch.up();
  await expect
    .poll(async () => (await savedDesigns(page))[0]?.messages.map(({ text }) => text))
    .toEqual(["Second", "First"]);
});

test("shows no sideways scrolling", async ({ page }) => {
  await create(page, "A rather long text for such a small phone");
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["/#/", "/#/cliparts", "/#/device", "/#/settings"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
});
