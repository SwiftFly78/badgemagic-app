import { describe, expect, it } from "vitest";
import { COLS, inkBox } from "./bitmap";
import { type Encoded, encodeMessage, OPEN } from "./encode";
import { type Message, MODES, type Mode } from "./message";
import {
  drawStep,
  durationMs,
  filmOf,
  frameMs,
  posterStep,
  showAt,
  speedFor,
  stepCount,
  totalMs,
} from "./player";
import { lines, message, rowsOf } from "./testing";

const encode = (content: Parameters<typeof message>[0], mode: Mode, more: Partial<Message> = {}) =>
  encodeMessage(message(content, { mode, ...more }), OPEN);
const lit = (columns: Uint16Array) => [...columns.keys()].filter((x) => columns[x]);
const raw = (mode: Mode, columns: number[]): Encoded => ({
  columns: Uint16Array.from(columns),
  mode,
  speed: 8,
  flash: false,
  marquee: false,
});

describe("player", () => {
  it("scrolls in from the right and out to the left", () => {
    const text = raw("left", [1, 2, 3, 4, 5, 6, 7, 8]);
    expect(stepCount(text)).toBe(52);
    expect(lit(drawStep(text, 0))).toEqual([]);
    expect(drawStep(text, 1)[43]).toBe(1);
    expect([...drawStep(text, 44).slice(0, 8)]).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...drawStep(text, 51).slice(0, 2)]).toEqual([8, 0]);
  });

  it("scrolls to the right in the opposite order", () => {
    const text = raw("right", [1, 2, 3, 4, 5, 6, 7, 8]);
    expect(drawStep(text, 1)[0]).toBe(8);
    expect(drawStep(text, 8)[0]).toBe(1);
  });

  it("centers a single narrow page", () => {
    const columns = drawStep(encode("A", "fixed"), 0);
    const { x, width } = inkBox({ height: 11, columns })!;
    expect(Math.abs(x - (COLS - x - width))).toBeLessThanOrEqual(1);
  });

  it("shows drawings where they were drawn", () => {
    for (const mode of ["fixed", "up", "snowflake", "laser", "picture"] as const) {
      const encoded = encode({ kind: "drawing", picture: lines(44, 3) }, mode);
      expect(lit(drawStep(encoded, posterStep(encoded))), mode).toEqual([3]);
    }
  });

  it("shows the fullest frame of an animation as a still", () => {
    const frames = [lines(44, 1), lines(44, 2, 3, 4), lines(44, 5)];
    const encoded = encode({ kind: "frames", frames }, "animation");
    expect(lit(drawStep(encoded, posterStep(encoded)))).toEqual([2, 3, 4]);
  });

  it("moves in, stays and moves out", () => {
    const page = encode({ kind: "drawing", picture: lines(44, 3) }, "up");
    const rows = [0, 1, 11, 21, 22, 23, 32].map((step) =>
      rowsOf(drawStep(page, step))
        .map((row) => row[3] === "#")
        .lastIndexOf(true),
    );
    expect(rows).toEqual([-1, 10, 10, 10, 10, 9, 0]);
  });

  it("plays the pages of every mode in reading order", () => {
    const pages = { kind: "drawing" as const, picture: lines(132, 3, 44 + 7, 88 + 11) };
    for (const mode of MODES.slice(2)) {
      const encoded = encode(pages, mode);
      const seen: number[] = [];
      for (let step = 0; step < stepCount(encoded); step++) {
        const columns = lit(drawStep(encoded, step));
        if (columns.length === 1 && seen.at(-1) !== columns[0]) seen.push(columns[0]!);
      }
      const order = seen.filter((x) => [3, 7, 11].includes(x));
      expect(order.slice(0, 3), mode).toEqual([3, 7, 11]);
    }
  });

  it("opens and closes the curtain", () => {
    const page = encode({ kind: "drawing", picture: lines(88, 0, 43, 44, 87) }, "picture");
    expect(stepCount(page)).toBe(2 * 44 + 22);
    expect(lit(drawStep(page, 0))).toEqual([21, 22]);
    expect(lit(drawStep(page, 5))).toEqual([16, 27]);
    expect(lit(drawStep(page, 30))).toEqual([0, 43]);
    expect(lit(drawStep(page, 88 + 5))).toEqual([0, 15, 28, 43]);
    expect(lit(drawStep(page, 88 + 21))).toEqual([]);
  });

  it("drops the rows of a snowflake from above", () => {
    const page = encode({ kind: "drawing", picture: lines(44, 3) }, "snowflake");
    const count = (step: number) => rowsOf(drawStep(page, step)).filter((r) => r[3] === "#").length;
    expect(count(0)).toBe(0);
    expect(count(11)).toBeGreaterThan(3);
    expect(count(11)).toBeLessThan(8);
    expect([22, 30, 44].map(count)).toEqual([11, 11, 11]);
    expect(count(65)).toBeLessThan(2);
  });

  it("smears the edge of a laser", () => {
    const page = encode({ kind: "drawing", picture: lines(44, 10) }, "laser");
    expect(lit(drawStep(page, 9))).toEqual([]);
    expect(lit(drawStep(page, 10))).toHaveLength(34);
    expect(lit(drawStep(page, 11))).toEqual([10]);
    expect(lit(drawStep(page, 88 + 11))).toEqual([]);
  });

  it("uses the speed of the badge", () => {
    expect(durationMs(encode("A", "fixed", { speed: 1 }))).toBe(44 * 200);
    expect(durationMs(encode("A", "fixed", { speed: 8 }))).toBe(44 * 25);
  });

  it("plays all messages in turn", () => {
    const messages = [encode("A", "fixed", { speed: 8 }), encode("B", "fixed", { speed: 1 })];
    expect(showAt(messages, 0).index).toBe(0);
    expect(showAt(messages, 1100).index).toBe(1);
    expect(showAt(messages, 1100 + 8800).index).toBe(0);
    expect(showAt([], 5).columns).toHaveLength(COLS);
  });

  it("flashes the picture but not the lights around it", () => {
    const flashing = [encode("A", "fixed", { flash: true })];
    expect(lit(showAt(flashing, 100).columns).length).toBeGreaterThan(0);
    expect(lit(showAt(flashing, 600).columns)).toEqual([]);
    const both = [encode("A", "fixed", { flash: true, marquee: true })];
    expect(lit(showAt(both, 600).columns).length).toBeGreaterThan(20);
  });

  it("lights every fourth LED of the edge", () => {
    const [top, ...rest] = rowsOf(showAt([encode("A", "fixed", { marquee: true })], 0).columns);
    expect(top!.slice(1, -1).match(/#/g)).toHaveLength(10);
    expect(rest.at(-1)!.slice(1, -1).match(/#/g)).toHaveLength(11);
  });
});

describe("film", () => {
  const still = encodeMessage(message("#", { mode: "fixed" }), OPEN);
  const moving = encodeMessage(message("#", { mode: "left", marquee: true }), OPEN);
  const sum = (messages: Encoded[], max: number) =>
    filmOf(messages, max).reduce((time, { duration }) => time + duration, 0);

  it("joins equal pictures", () => {
    expect(filmOf([still], 500)).toHaveLength(1);
  });

  it("takes as long as the badge, however few pictures are allowed", () => {
    for (const max of [500, 20])
      expect(sum([still, moving], max)).toBeCloseTo(totalMs([still, moving]));
    expect(filmOf([moving], 20).length).toBeLessThanOrEqual(21);
  });

  it("finds the speed that fits to the frames of a GIF", () => {
    expect(speedFor(frameMs(3))).toBe(3);
    expect(speedFor(1)).toBe(8);
    expect(speedFor(9999)).toBe(1);
  });
});
