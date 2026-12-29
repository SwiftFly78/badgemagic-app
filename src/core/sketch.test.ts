import { describe, expect, it } from "vitest";
import { type Bitmap, blank, fromRows, invert, rotate, toBadgeHeight, toRows } from "./bitmap";
import {
  addColumns,
  addFrames,
  back,
  change,
  cutColumns,
  drop,
  finished,
  forth,
  frameOf,
  moveFrame,
  moveSelection,
  newSketch,
  newTimeline,
  paint,
  record,
  removeFrame,
  removeSelected,
  type Sketch,
  select,
  selectAll,
  selectedPicture,
  setSolid,
  setWidth,
  showFrame,
  stamp,
  visible,
} from "./sketch";

const rows = (bitmap: Bitmap, from = 0, to = 2) => toRows(bitmap).slice(from, to);
const from = (...lines: string[]) =>
  newSketch([fromRows([...lines, ...Array(11 - lines.length).fill(".".repeat(lines[0]!.length))])]);
const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

describe("selection", () => {
  const start = from("##..", "#...");

  it("moves pixels", () => {
    const moved = moveSelection(select(start, box(0, 0, 2, 2)), 2, 0);
    expect(rows(visible(moved))).toEqual(["..##", "..#."]);
    expect(rows(frameOf(moved))).toEqual(["....", "...."]);
    expect(rows(frameOf(drop(moved)))).toEqual(["..##", "..#."]);
  });

  it("keeps pixels that are moved over the edge until it is dropped", () => {
    const outside = moveSelection(select(start, box(0, 0, 2, 2)), 3, 0);
    expect(rows(visible(outside))).toEqual(["...#", "...#"]);
    expect(rows(visible(moveSelection(outside, 1, 0)))).toEqual([".##.", ".#.."]);
  });

  it("lets the ground shine through unless it is solid", () => {
    const { frames } = start;
    const picture = fromRows([".#", "#."]);
    const placed = stamp({ ...start, frames }, picture, { x: 0, y: 0 }, false);
    expect(rows(visible(placed))).toEqual(["##..", "#..."]);
    expect(rows(visible(setSolid(placed, true)))).toEqual([".#..", "#..."]);
  });

  it("changes only the selected part", () => {
    const part = select(start, box(1, 0, 2, 2));
    expect(rows(visible(change(part, invert)))).toEqual(["#.#.", "###."]);
    expect(rows(visible(change(start, invert)))).toEqual(["..##", ".###"]);
  });

  it("turns around the center", () => {
    const line = from("....", "....", ".###", "....", "....");
    const turned = change(select(line, box(1, 2, 3, 1)), rotate);
    expect(rows(visible(turned), 0, 5)).toEqual(["....", "..#.", "..#.", "..#.", "...."]);
  });

  it("removes and copies", () => {
    const part = select(start, box(0, 0, 1, 2));
    expect(toRows(selectedPicture(part)!)).toEqual(["#", "#"]);
    expect(rows(frameOf(removeSelected(part)))).toEqual([".#..", "...."]);
    const pasted = stamp(start, fromRows(["#"]), { x: 3, y: 1 }, false);
    expect(rows(visible(removeSelected(pasted)))).toEqual(["##..", "#..."]);
  });

  it("stays inside", () => {
    expect(select(start, box(-3, -3, 5, 5)).selection!.box).toEqual(box(0, 0, 2, 2));
    expect(select(start, box(9, 0, 2, 2)).selection).toBeNull();
    expect(selectAll(start).selection!.box).toEqual(box(0, 0, 4, 11));
  });
});

describe("size", () => {
  it("grows for wide pictures only when it may", () => {
    const wide = toBadgeHeight(blank(60));
    wide.columns.fill(1);
    expect(frameOf(stamp(from("...."), wide, { x: 0, y: 0 }, false)).columns).toHaveLength(60);
    const fixed = stamp(from("...."), wide, { x: 0, y: 0 }, true);
    expect(rows(frameOf(drop(fixed)), 0, 1)).toEqual(["####"]);
  });

  it("adds and cuts columns", () => {
    const start = from("####");
    expect(rows(frameOf(addColumns(start, 1, 2)), 0, 1)).toEqual(["#..###"]);
    expect(rows(frameOf(setWidth(start, 2)), 0, 1)).toEqual(["##"]);
    const cut = cutColumns(select(from("#..###"), box(1, 0, 2, 1)));
    expect(rows(frameOf(cut), 0, 1)).toEqual(["####"]);
    expect(frameOf(cutColumns(selectAll(start))).columns).toHaveLength(1);
  });
});

describe("frames", () => {
  const frame = (text: string) => fromRows([text]);
  const names = (sketch: Sketch) => sketch.frames.map((picture) => toRows(picture)[0]);
  const three = newSketch([frame("#.."), frame(".#."), frame("..#")]);

  it("are added, moved and removed", () => {
    const added = addFrames(three, [frame("##."), frame(".##")]);
    expect(names(added)).toEqual(["#..", "##.", ".##", ".#.", "..#"]);
    expect(added.at).toBe(2);
    expect(names(moveFrame(added, 0))[0]).toBe(".##");
    expect(names(removeFrame(showFrame(three, 2)))).toEqual(["#..", ".#."]);
    expect(removeFrame(showFrame(three, 2)).at).toBe(1);
    expect(removeFrame(newSketch([frame("#")])).frames).toHaveLength(1);
  });

  it("keeps the floating pixels when another one is shown", () => {
    const placed = stamp(three, frame("##"), { x: 1, y: 0 }, true);
    expect(names(showFrame(placed, 1))[0]).toBe("###");
    expect(finished(placed)[0]).toEqual(frame("###"));
  });
});

describe("timeline", () => {
  const dot = (sketch: Sketch, x: number) => paint(sketch, [{ x, y: 0 }], true);
  const start = from("....");

  it("goes back and forth", () => {
    let time = newTimeline(start);
    time = record(time, dot(time.now, 0));
    time = record(time, dot(time.now, 1));
    expect(rows(back(back(time)).now.frames[0]!, 0, 1)).toEqual(["...."]);
    expect(rows(forth(back(time)).now.frames[0]!, 0, 1)).toEqual(["##.."]);
    expect(back(newTimeline(start)).now).toBe(start);
    const other = record(back(time), dot(back(time).now, 3));
    expect(other.future).toHaveLength(0);
    expect(rows(other.now.frames[0]!, 0, 1)).toEqual(["#..#"]);
  });

  it("does not count marking and strokes without effect", () => {
    const time = newTimeline(start);
    expect(record(time, select(start, box(0, 0, 1, 1))).past).toHaveLength(0);
    expect(record(time, dot(dot(start, 0), 0)).past).toHaveLength(1);
    const lit = dot(start, 0);
    expect(dot(lit, 0)).toBe(lit);
  });
});
