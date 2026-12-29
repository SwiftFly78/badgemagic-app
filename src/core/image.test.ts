import { describe, expect, it } from "vitest";
import { countPixels, toRows } from "./bitmap";
import { readGif, writeGif } from "./gif";
import {
  bestThreshold,
  contentBox,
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
