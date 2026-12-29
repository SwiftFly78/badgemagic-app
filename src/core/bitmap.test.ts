import { describe, expect, it } from "vitest";
import {
  blank,
  centered,
  clearBox,
  combine,
  concat,
  countPixels,
  crop,
  flip,
  fromHex,
  fromRows,
  inkBox,
  insertColumns,
  invert,
  isEmpty,
  mirror,
  removeColumns,
  resize,
  rotate,
  sameBitmap,
  shift,
  slice,
  toBadgeHeight,
  toHex,
  toRows,
  trim,
  widthOf,
} from "./bitmap";

const arrow = fromRows(["#..", "##.", "###", "##.", "#.."]);

describe("bitmap", () => {
  it("round trips through rows and hex", () => {
    expect(toRows(arrow)).toEqual(["#..", "##.", "###", "##.", "#.."]);
    expect(sameBitmap(fromHex(toHex(arrow), 5), arrow)).toBe(true);
    expect(() => fromHex("12")).toThrow();
    expect(() => fromHex("xyz")).toThrow();
  });

  it("finds the ink and trims to it", () => {
    const picture = combine(blank(20), arrow, 7, 3);
    expect(inkBox(picture)).toEqual({ x: 7, y: 3, width: 3, height: 5 });
    expect(sameBitmap(trim(picture), arrow)).toBe(true);
    expect(inkBox(blank(4))).toBeNull();
  });

  it("crops over the edges", () => {
    expect(toRows(crop(arrow, { x: -1, y: -1, width: 3, height: 3 }))).toEqual([
      "...",
      ".#.",
      ".##",
    ]);
    expect(toRows(crop(arrow, { x: 2, y: 2, width: 2, height: 2 }))).toEqual(["#.", ".."]);
  });

  it("combines in all modes, also partly outside", () => {
    const base = fromRows(["##", "##"]);
    const dot = fromRows(["#.", ".."]);
    expect(toRows(combine(base, dot, 0, 0, "erase"))).toEqual([".#", "##"]);
    expect(toRows(combine(base, dot, 0, 0, "toggle"))).toEqual([".#", "##"]);
    expect(toRows(combine(base, dot, 0, 0, "replace"))).toEqual(["#.", ".."]);
    expect(toRows(combine(blank(2, 2), arrow, -1, -1, "add"))).toEqual(["#.", "##"]);
    expect(toRows(combine(blank(2, 2), dot, 5, 5, "add"))).toEqual(["..", ".."]);
  });

  it("does not change its input", () => {
    const base = blank(3, 5);
    combine(base, arrow, 0, 0);
    invert(base);
    expect(isEmpty(base)).toBe(true);
  });

  it("mirrors, flips and rotates", () => {
    const corner = fromRows(["##", "#.", "#."]);
    expect(toRows(mirror(corner))).toEqual(["##", ".#", ".#"]);
    expect(toRows(flip(corner))).toEqual(["#.", "#.", "##"]);
    expect(toRows(rotate(corner))).toEqual(["###", "..#"]);
    let turned = corner;
    for (let i = 0; i < 4; i++) turned = rotate(turned);
    expect(sameBitmap(turned, corner)).toBe(true);
  });

  it("wraps around when shifting", () => {
    const dot = fromRows(["#..", "...", "..."]);
    expect(toRows(shift(dot, -1, -1))).toEqual(["...", "...", "..#"]);
    expect(sameBitmap(shift(dot, 3, 3), dot)).toBe(true);
    expect(widthOf(shift(blank(0), 1, 1))).toBe(0);
  });

  it("inserts, removes and resizes columns", () => {
    expect(toRows(insertColumns(arrow, 1, 2))[2]).toBe("#..##");
    expect(toRows(removeColumns(arrow, 0, 2))[2]).toBe("#");
    expect(widthOf(resize(arrow, 50))).toBe(50);
    expect(widthOf(removeColumns(arrow, 2, 10))).toBe(2);
  });

  it("clears a box and counts pixels", () => {
    expect(countPixels(arrow)).toBe(9);
    expect(countPixels(clearBox(arrow, { x: 0, y: 0, width: 1, height: 5 }))).toBe(4);
    expect(countPixels(invert(arrow))).toBe(15 - 9);
  });

  it("splits into pages and centers", () => {
    const strip = concat([toBadgeHeight(arrow), blank(50)]);
    const pages = slice(strip);
    expect(pages.map(widthOf)).toEqual([44, 44]);
    expect(isEmpty(pages[1]!)).toBe(true);
    expect(inkBox(centered(strip))).toMatchObject({ x: 20, width: 3 });
    expect(slice(blank(0))).toHaveLength(1);
  });

  it("centers smaller pictures vertically", () => {
    expect(inkBox(toBadgeHeight(arrow))).toMatchObject({ y: 3, height: 5 });
  });
});
