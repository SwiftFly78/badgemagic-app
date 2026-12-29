import { describe, expect, it } from "vitest";
import { type Bitmap, fromRows, inkBox, isEmpty, toRows, widthOf } from "./bitmap";
import { INLAY, layoutText, type TextSource } from "./text";

const source = (text: string, more: Partial<TextSource> = {}): TextSource => ({
  text,
  inlays: [],
  font: "bold",
  twoLines: false,
  ...more,
});
const strip = (text: string, more?: Partial<TextSource>) =>
  layoutText(source(text, more), false).pages[0]!;
const pages = (text: string, more?: Partial<TextSource>) =>
  layoutText(source(text, more), true).pages;
const heart = fromRows([".#.#.", "#####", "#####", ".###.", "..#.."]);

describe("text", () => {
  it("sets letters with one column between them", () => {
    expect(toRows(strip("Hi"))).toEqual(
      [
        "...........",
        "##...##..##",
        "##...##..##",
        "##...##....",
        "##...##.###",
        "#######..##",
        "##...##..##",
        "##...##..##",
        "##...##..##",
        "##...##.####",
        "...........",
      ].map((row) => row.padEnd(12, ".")),
    );
  });

  it("keeps spaces between words", () => {
    const one = widthOf(strip("A"));
    expect(widthOf(strip("A A"))).toBe(2 * one + 4);
    expect(widthOf(strip("A  A"))).toBe(2 * one + 7);
  });

  it("shows characters that had a special meaning in the old app", () => {
    expect(layoutText(source("<abcd> |"), false).missing).toEqual([]);
    expect(widthOf(strip("a|b"))).toBeGreaterThan(widthOf(strip("ab")));
  });

  it("knows Cyrillic, Greek and accents in every font", () => {
    for (const font of ["bold", "tall", "slim", "small", "tiny"] as const) {
      const text = "Привет Ελλάδα Žluťoučký Größe €";
      expect(layoutText(source(text, { font }), false).missing, font).toEqual([]);
    }
  });

  it("hands unknown characters to the drawing function in one piece", () => {
    const asked: string[] = [];
    const draw = (text: string): Bitmap => {
      asked.push(text);
      return fromRows(Array(11).fill("###"));
    };
    const { missing, pages } = layoutText(source("a नमस्ते b"), false, { draw });
    expect(asked).toEqual(["नमस्ते"]);
    expect(missing).toEqual([]);
    expect(isEmpty(pages[0]!)).toBe(false);
  });

  it("reports characters nobody can draw", () => {
    expect(layoutText(source("a字"), false).missing).toEqual(["字"]);
  });

  it("puts pictures into the text", () => {
    const picture = strip(`I${INLAY}U`, { inlays: [heart] });
    expect(widthOf(picture)).toBe(widthOf(strip("IU")) + 5 + 1);
  });

  it("breaks pages between words", () => {
    const result = pages("Hello big World");
    expect(result.length).toBeGreaterThan(1);
    for (const page of result) {
      expect(widthOf(page)).toBe(44);
      const { x, width } = inkBox(page)!;
      expect(Math.abs(x - (44 - x - width))).toBeLessThanOrEqual(1);
    }
  });

  it("cuts words that are wider than a page", () => {
    const result = pages("WWWWWWWWWWWW");
    expect(result.length).toBeGreaterThan(1);
    expect(result.every((page) => !isEmpty(page))).toBe(true);
  });

  it("starts a new page on every line break", () => {
    expect(pages("A\nB")).toHaveLength(2);
    expect(pages("A\n\nB").map(isEmpty)).toEqual([false, true, false]);
    expect(pages("A\n")).toHaveLength(1);
    expect(pages("")).toHaveLength(1);
  });

  it("sets two lines on one page", () => {
    const [page, ...rest] = pages("MARIA\nFOSSASIA", { twoLines: true });
    expect(rest).toEqual([]);
    const rows = toRows(page!);
    expect(rows[5]).toBe(".".repeat(44));
    expect(rows[0]).toContain("#");
    expect(rows[10]).toContain("#");
  });

  it("keeps tails of the lower line visible", () => {
    const [page] = pages("AAA\ngyp", { twoLines: true });
    const [plain] = pages("AAA\nace", { twoLines: true });
    expect(inkBox(page!)!.height).toBe(11);
    expect(inkBox(plain!)!.height).toBe(11);
  });

  it("splits a single line into two similar halves", () => {
    const [page] = pages("Hello World", { twoLines: true });
    expect(toRows(page!)[5]).toBe(".".repeat(44));
    expect(inkBox(page!)!.width).toBeLessThan(25);
  });

  it("places a picture beside two lines", () => {
    const [page, ...rest] = pages(`${INLAY}Maria\nBerlin`, { twoLines: true, inlays: [heart] });
    expect(rest).toEqual([]);
    expect(inkBox(page!)!.width).toBeGreaterThan(5 + 2 + 15);
  });

  it("orders words from right to left for Hebrew", () => {
    const draw = (text: string) => fromRows(Array(11).fill("#".repeat(text === "אב" ? 2 : 5)));
    const { pages } = layoutText(source("אב שלום"), false, { draw });
    expect(toRows(pages[0]!)[0]).toBe("#####....##");
  });
});

it("puts emojis beside two lines", () => {
  const heart = fromRows(Array(11).fill("###"));
  const emoji = (char: string) => (char === "❤️" ? heart : undefined);
  const source = { text: "ab ❤️ cd", inlays: [], font: "bold", twoLines: true } as const;
  const [strip] = layoutText(source, false, { emoji }).pages;
  const same = layoutText({ ...source, text: `ab ${INLAY} cd`, inlays: [heart] }, false).pages[0]!;
  expect(toRows(strip!)).toEqual(toRows(same));
  expect(toRows(strip!)[0]).toContain("###");
});

it("does not cut letters of system fonts into two lines", () => {
  const draw = () => fromRows(Array(11).fill("#####"));
  const source = { text: "नमस्ते", inlays: [], font: "bold" } as const;
  expect(layoutText({ ...source, twoLines: false }, true, { draw }).missing).toEqual([]);
  expect(layoutText({ ...source, twoLines: true }, true, { draw }).missing.join("")).toBe("नमस्ते");
});
