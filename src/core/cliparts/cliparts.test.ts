import { describe, expect, it } from "vitest";
import { inkBox, ROWS, widthOf } from "../bitmap";
import { CATEGORIES, CLIPARTS, pictureOfEmoji } from ".";

describe("cliparts", () => {
  it("have unique names", () => {
    expect(new Set(CLIPARTS.map(({ id }) => id)).size).toBe(CLIPARTS.length);
    expect(CLIPARTS.length).toBeGreaterThan(100);
    expect(CATEGORIES.length).toBeLessThanOrEqual(10);
  });

  it("are drawn without empty edges and fit the badge", () => {
    for (const { id, picture } of CLIPARTS) {
      expect(picture.height, id).toBeLessThanOrEqual(ROWS);
      expect(inkBox(picture), id).toEqual({
        x: 0,
        y: 0,
        width: widthOf(picture),
        height: picture.height,
      });
    }
  });

  it("replace emojis with and without variants", () => {
    const heart = pictureOfEmoji("❤");
    expect(heart).toBeDefined();
    expect(pictureOfEmoji("❤️")).toBe(heart);
    expect(pictureOfEmoji("👍🏽")).toBe(pictureOfEmoji("👍"));
    expect(pictureOfEmoji("🦑")).toBeUndefined();
  });
});
