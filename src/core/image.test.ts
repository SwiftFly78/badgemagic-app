import { describe, expect, it } from "vitest";
import { countPixels, toRows } from "./bitmap";
import { readGif, writeGif } from "./gif";
import {
  bestThreshold,
  contentBox,
  convert,
  looksInverted,
  type Pixels,
  scale,
  toBitmap,
  toGray,
} from "./image";

/** "#" is black, "." white, " " transparent, "+" gray. */
function pixels(...rows: string[]): Pixels {
  const width = rows[0]!.length;
  const data = new Uint8ClampedArray(width * rows.length * 4);
  rows.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      const char = row[x]!;
      const light = char === "#" ? 0 : char === "+" ? 128 : 255;
      data.set([light, light, light, char === " " ? 0 : 255], (y * width + x) * 4);
    }
  });
  return { width, height: rows.length, data };
}

const whole = { x: 0, y: 0 };

describe("pictures", () => {
  it("recognizes dark drawings on a light ground", () => {
    expect(looksInverted(pixels(".....", ".###.", "....."))).toBe(true);
    expect(looksInverted(pixels("#####", "#...#", "#####"))).toBe(false);
    expect(looksInverted(pixels("     ", " ### ", "     "))).toBe(true);
    expect(looksInverted(pixels("     ", " ... ", "     "))).toBe(false);
  });

  it("scales by area", () => {
    const gray = toGray(pixels("..##", "..##", "####", "####"), false);
    const small = scale(gray, { ...whole, width: 4, height: 4 }, 2, 2);
    expect([...small.values]).toEqual([1, 0, 0, 0]);
    expect(toRows(toBitmap(small, 0.5))).toEqual(["#.", ".."]);
  });

  it("scales up and beyond the edges", () => {
    const gray = toGray(pixels("."), false);
    expect([...scale(gray, { ...whole, width: 1, height: 1 }, 2, 2).values]).toEqual([1, 1, 1, 1]);
    expect([...scale(gray, { x: -1, y: 0, width: 2, height: 1 }, 2, 1).values]).toEqual([0, 1]);
  });

  it("finds the level between dark and bright", () => {
    const level = bestThreshold(toGray(pixels("##..", "#+.."), false));
    expect(level).toBeGreaterThan(0.1);
    expect(level).toBeLessThan(0.95);
    expect(bestThreshold(toGray(pixels("####"), false))).toBe(0.5);
  });

  it("keeps the brightness when dithering", () => {
    const gray = { width: 20, height: 11, values: new Float32Array(220).fill(0.3) };
    const count = countPixels(toBitmap(gray, 0.5, true));
    expect(count).toBeGreaterThan(50);
    expect(count).toBeLessThan(82);
  });

  it("finds the drawing", () => {
    expect(contentBox(toGray(pixels("####", "#..#", "####"), false))).toEqual({
      x: 1,
      y: 1,
      width: 2,
      height: 1,
    });
  });
});

describe("GIF", () => {
  it("can be read again after writing", () => {
    const on = Uint16Array.from({ length: 44 }, () => 0x7ff);
    const bytes = writeGif(
      [
        { columns: on, duration: 200 },
        { columns: new Uint16Array(44), duration: 50 },
      ],
      "#ff3b30",
      6,
    );
    const frames = readGif(bytes);
    expect(frames.map(({ duration }) => duration)).toEqual([200, 50]);
    expect([frames[0]!.width, frames[0]!.height]).toEqual([44 * 6 + 12, 11 * 6 + 12]);
    const center = (6 + 3) * frames[0]!.width + 6 + 3;
    expect([...frames[0]!.data.slice(center * 4, center * 4 + 3)]).toEqual([255, 59, 48]);
    expect(frames[1]!.data[center * 4]).toBeLessThan(60);
  });

  it("rejects other files", () => {
    expect(() => readGif(new Uint8Array(20))).toThrow();
  });
});

describe("conversion", () => {
  const options = {
    size: "fit",
    position: 0.5,
    brightness: 0,
    dither: false,
    framed: false,
  } as const;
  const big = (rows: string[], size: number) =>
    pixels(
      ...rows.flatMap((row) => Array(size).fill([...row].map((c) => c.repeat(size)).join(""))),
    );

  it("keeps every pixel of enlarged pixel art", () => {
    const cross = ["#...#", ".#.#.", "..#..", ".#.#.", "#...#"];
    const [picture] = convert([toGray(big(cross, 12), true)], options);
    expect(toRows(picture!).slice(3, 8)).toEqual(cross);
    expect(countPixels(picture!)).toBe(9);
  });

  it("does not take big shapes for pixel art", () => {
    const [picture] = convert([toGray(big(["....", ".##.", ".##.", "...."], 50), true)], options);
    expect(toRows(picture!)).toEqual(Array(11).fill("#".repeat(11)));
  });

  it("uses the full height for bigger pictures", () => {
    const disc = pixels(
      ...Array.from({ length: 50 }, (_, y) =>
        Array.from({ length: 80 }, (_, x) =>
          (x - 40) ** 2 + (y - 25) ** 2 < 400 ? "#" : ".",
        ).join(""),
      ),
    );
    const [picture] = convert([toGray(disc, true)], options);
    expect(picture!.columns).toHaveLength(11);
    expect(toRows(picture!)[0]).toMatch(/#{3}/);
    expect(toRows(picture!)[10]).toMatch(/#{3}/);
  });

  it("covers the display and lets choose the part", () => {
    const half = pixels(...Array(60).fill("#".repeat(80)), ...Array(60).fill(".".repeat(80)));
    const gray = [toGray(half, false)];
    const fill = { ...options, size: "fill" } as const;
    const lit = (position: number) => countPixels(convert(gray, { ...fill, position })[0]!);
    expect(convert(gray, fill)[0]!.columns).toHaveLength(44);
    expect(lit(1)).toBe(44 * 11);
  });

  it("makes all frames as big as the display", () => {
    const dot = (row: string) => toGray(big([".....", ".....", row, ".....", "....."], 30), true);
    const frames = convert([dot("#...."), dot(".#...")], { ...options, framed: true });
    for (const frame of frames) expect([frame.columns.length, frame.height]).toEqual([44, 11]);
    expect(frames.map(countPixels)).toEqual([1, 1]);
  });

  it("switches more lights on when it gets brighter", () => {
    const shades = pixels("#+.+#+.#", "+#.#+.#+", ".+#+.#+.", "#.+#.+#.").data;
    const gray = [toGray({ width: 8, height: 4, data: shades }, false)];
    const lit = [-1, 0, 1].map((brightness) =>
      countPixels(convert(gray, { ...options, brightness })[0]!),
    );
    expect(lit[0]).toBeLessThanOrEqual(lit[1]!);
    expect(lit[1]).toBeLessThanOrEqual(lit[2]!);
    expect(lit[0]).toBeLessThan(lit[2]!);
  });
});
