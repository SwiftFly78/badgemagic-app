import { describe, expect, it } from "vitest";
import { blank, fromRows, invert, sameBitmap, trimSides, widthOf } from "./bitmap";
import {
  encodeMessage,
  encodeMessages,
  fromSegments,
  MAX_BYTES,
  OPEN,
  ORIGINAL,
  packTransfer,
  sizeOf,
  toPackets,
  toSegments,
} from "./encode";
import type { Message, Mode, Speed } from "./message";
import { hex, lines, message } from "./testing";

const now = new Date(2026, 11, 22, 13, 5, 9);
const bitsOf = (text: string) => hex(toSegments(encodeMessage(message(text), OPEN).columns));
const pack = (messages: Message[], brightness?: 25 | 50 | 75 | 100) =>
  packTransfer(encodeMessages(messages, OPEN), now, brightness);
const drawing = (width: number, ...at: number[]) => ({
  kind: "drawing" as const,
  picture: lines(width, ...at),
});

describe("bytes of the old app", () => {
  it("draws the same letters", () => {
    expect(bitsOf("Hii!")).toBe(
      "00c6c6c6c6fec6c6c6c600" + "00636300e763636363f700" + "00183c3c3c181800189800",
    );
    expect(bitsOf("AB")).toBe("00386cc6c6fec6c6c6c600" + "00fc6666667c666666fc00");
    expect(bitsOf("C")).toBe("007cc6c6c0c0c0c6c67c00");
  });

  it("writes the same sizes", () => {
    const sizes = (text: string) => encodeMessage(message(text), OPEN).columns.length / 8;
    expect(sizes("A")).toBe(1);
    // The old app also counted the empty column after the last dot and sent 2.
    expect(sizes("...")).toBe(1);
    expect(sizes("abcdefghijklmnopqrstuvwxyz")).toBe(25);
    expect(sizes("_".repeat(500))).toBe(0x233);
    expect(sizes("ÇÇÇÇÇabc")).toBe(8);
    expect(sizes("")).toBe(0);
  });

  it("writes the same modes, speeds and effects", () => {
    const modes: [Mode, Speed][] = [
      ["right", 1],
      ["left", 2],
      ["up", 3],
      ["fixed", 4],
      ["animation", 5],
      ["snowflake", 6],
      ["picture", 7],
      ["laser", 8],
    ];
    const flashing = [1, 1, 0, 0, 1, 0, 1, 0];
    const bytes = pack(
      modes.map(([mode, speed], i) =>
        message("A", { mode, speed, flash: flashing[i] === 1, marquee: flashing[i] === 0 }),
      ),
    );
    expect(hex(bytes.subarray(0, 6))).toBe("77616e670000");
    expect(hex(bytes.subarray(6, 8))).toBe("53ac");
    expect(hex(bytes.subarray(8, 16))).toBe("0110223445566778");
    expect(hex(bytes.subarray(38, 44))).toBe("ea0c160d0509");
  });
});

describe("transfer", () => {
  it("starts the pictures after the 64 byte header", () => {
    const bytes = pack([message("A"), message("BB")]);
    expect(bytes.length).toBe(64 + 11 * 3);
    expect(hex(bytes.subarray(16, 32))).toBe(`00010002${"00".repeat(12)}`);
    expect(hex(bytes.subarray(64, 75))).toBe("00386cc6c6fec6c6c6c600");
  });

  it("keeps the brightness in the sixth byte", () => {
    expect([25, 50, 75, 100].map((level) => pack([message("A")], level as 25)[5])).toEqual([
      0x40, 0x20, 0x10, 0,
    ]);
  });

  it("skips messages without content", () => {
    expect(encodeMessages([message(""), message("A"), message(drawing(44))], OPEN)).toHaveLength(1);
  });

  it("refuses more than the badge can store", () => {
    const wide = message(drawing(5904, 0, 5903));
    expect(pack([wide])).toHaveLength(8182);
    expect(() => pack([wide, message("A")])).toThrow(`8193 bytes, the limit is ${MAX_BYTES}`);
    expect(() => pack(Array(9).fill(message("A")))).toThrow();
  });

  it("cuts into packets filled with zeros", () => {
    const packets = toPackets(pack([message("A")]), 16);
    expect(packets.map(({ length }) => length)).toEqual([16, 16, 16, 16, 16]);
    expect(hex(packets[4]!)).toBe("00386cc6c6fec6c6c6c600".padEnd(32, "0"));
  });

  it("reads its own segments", () => {
    const picture = fromRows(
      Array.from({ length: 11 }, (_, y) => "#".repeat(y + 1).padEnd(16, ".")),
    );
    expect(sameBitmap(fromSegments(toSegments(picture.columns)), picture)).toBe(true);
  });
});

describe("pages", () => {
  const widths = (content: Partial<Message["content"]>, mode: Mode) =>
    [OPEN, ORIGINAL].map(
      (profile) => encodeMessage(message(content, { mode }), profile).columns.length,
    );

  it("lets the badge center narrow pages", () => {
    expect(widths({ text: "A" }, "fixed")).toEqual([8, 8]);
  });

  it("sends off center and wide pages without an empty page behind", () => {
    expect(widths(drawing(44, 3), "fixed")).toEqual([88, 48]);
    expect(widths(drawing(44, 0, 43), "up")).toEqual([88, 48]);
  });

  it("avoids the modes that jump with centered pages", () => {
    expect(widths({ text: "A" }, "laser")).toEqual([88, 8]);
    expect(widths({ text: "A" }, "picture")).toEqual([88, 8]);
  });

  it("uses the page width of each firmware", () => {
    expect(widths(drawing(88, 0, 87), "animation")).toEqual([88, 96]);
    expect(widths(drawing(132, 0, 131), "animation")).toEqual([264, 144]);
  });

  it("repeats only the last page when there is no room to play twice", () => {
    const frames = Array.from({ length: 101 }, (_, i) => lines(44, i % 44));
    const encoded = encodeMessages(
      [message({ kind: "frames", frames }, { mode: "animation" })],
      OPEN,
    );
    expect(encoded[0]!.columns.length).toBe(102 * 44);
    expect(sizeOf(encoded)).toBeLessThanOrEqual(MAX_BYTES);
  });

  it("inverts pages completely and strips with a border", () => {
    const text = encodeMessage(message("A", { invert: true }), OPEN).columns;
    const plain = invert(
      trimSides({ height: 11, columns: encodeMessage(message("A"), OPEN).columns }),
    );
    expect(text[0]).toBe(0x7ff);
    expect([...text.slice(1, 8)]).toEqual([...plain.columns]);
    expect(text[8]).toBe(0x7ff);
    const page = encodeMessage(message("A", { invert: true, mode: "fixed" }), OPEN).columns;
    expect(page.length).toBe(88);
    expect(page.filter((column) => column === 0x7ff).length).toBeGreaterThan(70);
  });

  it("does not center drawings that the user placed elsewhere", () => {
    const { columns } = encodeMessage(message(drawing(44, 3), { mode: "fixed" }), OPEN);
    expect([...columns.keys()].filter((x) => columns[x])).toEqual([3, 47]);
  });

  it("has nothing to send for an empty picture", () => {
    expect(widths({ kind: "drawing", picture: blank(44) }, "fixed")).toEqual([0, 0]);
    expect(widthOf(blank(0))).toBe(0);
  });
});
