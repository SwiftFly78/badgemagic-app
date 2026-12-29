import { describe, expect, it } from "vitest";
import { blank, countPixels, fromRows, inkBox, toRows } from "./bitmap";
import { drawShape, floodMask, linePoints, type Shape } from "./shapes";

const canvas = blank(12);
const rows = (shape: Shape, w: number, h: number, filled = false) =>
  toRows(drawShape(shape, { x: 0, y: 0 }, { x: w - 1, y: h - 1 }, filled, blank(w, h)));

describe("shapes", () => {
  it("draws the same line in both directions with both ends", () => {
    const line = linePoints({ x: 0, y: 0 }, { x: 5, y: 2 });
    expect(line[0]).toEqual({ x: 0, y: 0 });
    expect(line.at(-1)).toEqual({ x: 5, y: 2 });
    expect(line).toHaveLength(6);
  });

  it("draws a single pixel when start and end are the same", () => {
    for (const shape of ["line", "rectangle", "ellipse", "triangle", "diamond"] as const)
      expect(countPixels(drawShape(shape, { x: 3, y: 3 }, { x: 3, y: 3 }, false, canvas))).toBe(1);
  });

  it("draws rectangles", () => {
    expect(rows("rectangle", 4, 3)).toEqual(["####", "#..#", "####"]);
    expect(rows("rectangle", 4, 3, true)).toEqual(["####", "####", "####"]);
  });

  it("draws round and symmetric ellipses", () => {
    expect(rows("ellipse", 5, 5)).toEqual([".###.", "#...#", "#...#", "#...#", ".###."]);
    for (const shape of ["ellipse", "triangle", "diamond", "heart", "star"] as const)
      for (const width of [5, 8, 11, 12])
        for (const row of rows(shape, width, 11, true))
          expect(row, `${shape} ${width}`).toBe([...row].reverse().join(""));
  });

  it("fills the whole box", () => {
    for (const shape of ["rectangle", "ellipse", "triangle", "diamond", "heart", "star"] as const)
      for (const width of [7, 10, 11, 16])
        expect(
          inkBox(drawShape(shape, { x: 0, y: 0 }, { x: width - 1, y: 10 }, true, blank(20))),
        ).toEqual({ x: 0, y: 0, width, height: 11 });
  });

  it("ignores everything outside of the picture", () => {
    const shape = drawShape("rectangle", { x: -5, y: -5 }, { x: 40, y: 40 }, true, canvas);
    expect(countPixels(shape)).toBe(12 * 11);
  });

  it("fills only the connected area", () => {
    const picture = fromRows(["..#..", "..#..", "..#.."]);
    expect(toRows(floodMask(picture, { x: 0, y: 1 }))).toEqual(["##...", "##...", "##..."]);
    expect(toRows(floodMask(picture, { x: 2, y: 0 }))).toEqual(["..#..", "..#..", "..#.."]);
  });
});
