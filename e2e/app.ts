import { test as base, type ConsoleMessage, expect, type Page } from "@playwright/test";
import { fromColumns, ROWS, toRows } from "~/core/bitmap";
import type { Mode, Speed } from "~/core/message";
import { type FakeOptions, type FakeState, installFakeBadge } from "~/device/fake";
import { firstView } from "~/ui/draw/view";

interface Options {
  /** What kind of badge is there. Without one the browser has no Bluetooth and no USB. */
  fake: FakeOptions | null;
}

function removeDevices(): void {
  for (const name of ["bluetooth", "hid", "usb"])
    delete (Navigator.prototype as unknown as Record<string, unknown>)[name];
}

/** WebKit does not know all viewport settings, and browsers look for an icon next to plain text. */
const isHarmless = (message: ConsoleMessage) =>
  message.text().includes("interactive-widget") || message.location().url.endsWith("/favicon.ico");

export const test = base.extend<Options>({
  fake: [null, { option: true }],
  page: async ({ page, fake }, use) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && !isHarmless(message)) problems.push(message.text());
    });
    if (fake) await page.addInitScript(installFakeBadge, fake);
    else await page.addInitScript(removeDevices);
    await use(page);
    expect(problems).toEqual([]);
  },
});
export { expect };

/** Creates the first design on the start page. */
export async function create(page: Page, text: string): Promise<void> {
  await page.goto("/");
  await page.getByRole("textbox").fill(text);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("button", { name: "Send to badge" })).toBeVisible();
}

export async function badgeState<K extends keyof FakeState>(page: Page, key: K) {
  return page.evaluate((name) => {
    const { fakeBadge } = globalThis as unknown as { fakeBadge: FakeState };
    return JSON.parse(
      JSON.stringify(fakeBadge[name], (_, value) =>
        value instanceof Uint8Array ? Array.from(value) : value,
      ),
    );
  }, key);
}

interface SavedMessage {
  mode: Mode;
  speed: Speed;
  text?: string;
  /** The drawing or the frames as rows of "#" and ".". */
  pictures: string[][];
}

/** The designs as they are in the storage of the browser, the newest first. */
export async function savedDesigns(
  page: Page,
): Promise<{ name: string; messages: SavedMessage[] }[]> {
  const badges = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const opening = indexedDB.open("badgemagic");
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const reading = opening.result.transaction("badges").objectStore("badges").getAll();
          reading.onsuccess = () => {
            opening.result.close();
            resolve(
              JSON.stringify(reading.result, (_, value) =>
                value instanceof Uint16Array ? Array.from(value) : value,
              ),
            );
          };
        };
      }),
  );
  type Picture = { columns: number[]; height: number };
  type Raw = {
    name: string;
    updatedAt: number;
    messages: {
      mode: Mode;
      speed: Speed;
      content: { text?: string; picture?: Picture; frames?: Picture[] };
    }[];
  };
  const rows = ({ columns, height }: Picture) => toRows(fromColumns(columns, height));
  return (JSON.parse(badges) as Raw[])
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(({ name, messages }) => ({
      name,
      messages: messages.map(({ mode, speed, content }) => ({
        mode,
        speed,
        text: content.text,
        pictures: (content.frames ?? (content.picture ? [content.picture] : [])).map(rows),
      })),
    }));
}

/** Waits until the first picture of the newest design is stored like this. */
export async function expectPicture(
  page: Page,
  rows: string[] | ((rows: string[]) => unknown),
  value?: unknown,
): Promise<void> {
  const read = async () => (await savedDesigns(page))[0]?.messages[0]?.pictures[0] ?? [];
  if (Array.isArray(rows)) await expect.poll(read).toEqual(rows);
  else await expect.poll(async () => rows(await read())).toEqual(value);
}

/** Opens the editor with an empty drawing. */
export async function openEditor(page: Page): Promise<void> {
  await page.goto("/#/new");
  await page.getByText("Drawing", { exact: true }).click();
  await page.getByRole("button", { name: "Start drawing" }).click();
  await expect(page.getByRole("application")).toBeVisible();
}

/** Where a light of the drawing is on the screen, as long as nobody has zoomed or scrolled. */
export async function spotOf(page: Page, x: number, y: number, columns = 44) {
  const box = (await page.getByRole("application").boundingBox())!;
  const touch = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  const view = firstView(box, columns, touch);
  return {
    x: box.x + (x + 0.5 - view.x) * view.pitch,
    y: box.y + (y + 0.5 - view.y) * view.pitch,
  };
}

export async function drag(page: Page, from: [number, number], to: [number, number], columns = 44) {
  const start = await spotOf(page, ...from, columns);
  const end = await spotOf(page, ...to, columns);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2);
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
}

/** All rows of an empty display with some of them replaced. */
export function picture(rows: Record<number, string>, columns = 44): string[] {
  return Array.from({ length: ROWS }, (_, y) => (rows[y] ?? "").padEnd(columns, "."));
}
