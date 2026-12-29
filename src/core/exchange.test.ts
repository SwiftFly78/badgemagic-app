import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { concat, fromRows, sameBitmap, trimSides, widthOf } from "./bitmap";
import { encodeMessage, OPEN, ORIGINAL, toSegments } from "./encode";
import {
  FormatError,
  findCode,
  packLink,
  readFile,
  readPackage,
  unpackLink,
  writePackage,
} from "./exchange";
import type { Message } from "./message";
import { hex, lines, message } from "./testing";
import { INLAY } from "./text";

const heart = trimSides(fromRows(["...........", ...Array(9).fill("#.#"), "..........."]));
const hello = {
  text: ["00c6c6c6c6fec6c6c6c600", "00636300e763636363f700", "00183c3c3c181800189800"],
};
const old = (more: object = {}) => ({
  messages: [{ ...hello, flash: false, marquee: true, speed: "0x40", mode: "0x00", ...more }],
});
const wire = (item: Omit<Message, "id">) =>
  hex(toSegments(encodeMessage({ ...item, id: "" }, OPEN).columns));
const oldHex = (picture: ReturnType<typeof lines>) =>
  (hex(toSegments(picture.columns)).match(/.{22}/g) ?? []) as string[];

describe("files of Badge Magic 1.x", () => {
  it("keep their picture, speed and effects", () => {
    const { badges } = readFile(JSON.stringify(old()), "My badge.json");
    expect(badges[0]!.name).toBe("My badge");
    const [item] = badges[0]!.messages;
    expect(item).toMatchObject({ mode: "left", speed: 5, marquee: true, flash: false });
    expect(wire(item!)).toBe(hello.text.join(""));
  });

  it("may have a single message without a list", () => {
    const { badges } = readPackage(hello, "x");
    expect(badges[0]!.messages[0]).toMatchObject({ mode: "left", speed: 8 });
  });

  it("keep inverted pictures as they are", () => {
    const [item] = readPackage(old({ invert: true })).badges[0]!.messages;
    expect(item!.invert).toBe(false);
    expect(wire(item!)).toBe(hello.text.join(""));
  });

  it("get rid of the empty columns between pages", () => {
    const strip = concat([lines(48, 3), lines(48, 7)]);
    const read = (mode: string) =>
      readPackage(old({ text: oldHex(strip), mode })).badges[0]!.messages[0]!;
    const still = read("0x04");
    expect(still.content.kind).toBe("drawing");
    const animated = read("0x05");
    expect(animated.content.kind).toBe("frames");
    for (const item of [still, animated]) {
      const { columns } = encodeMessage({ ...item, id: "" }, OPEN);
      expect([...columns.keys()].filter((x) => columns[x])).toEqual([3, 44 + 7]);
      expect(encodeMessage({ ...item, id: "" }, ORIGINAL).columns).toEqual(strip.columns);
    }
  });

  it("replace the numbers of special animations", () => {
    const [item] = readPackage(old({ mode: "0x09" })).badges[0]!.messages;
    expect(item!.mode).toBe("animation");
    expect(item!.content).toMatchObject({ kind: "frames" });
  });

  it("include cliparts as rows of pixels", () => {
    const { cliparts } = readFile("[[1,0,0],[0,1,0]]", "dot.json");
    expect(cliparts[0]!.name).toBe("dot");
    expect(widthOf(cliparts[0]!.picture)).toBe(2);
    expect(cliparts[0]!.picture.height).toBe(11);
  });

  it("can come from a QR code", async () => {
    const json = JSON.stringify({ name: "Maria", badge: old() });
    const code = `BMQR1:${gzipSync(json).toString("base64url")}`;
    expect(findCode(code)).toBe(code);
    const { badges } = await unpackLink(code);
    expect(badges[0]!.name).toBe("Maria");
    const padded = `BMQR1:${gzipSync(json).toString("base64").replaceAll("+", "-").replaceAll("/", "_")}`;
    expect((await unpackLink(padded)).badges).toHaveLength(1);
  });
});

describe("own format", () => {
  const badge = {
    name: "Test",
    messages: [
      message({ text: `I ${INLAY} LED`, inlays: [heart], font: "slim", twoLines: true }),
      message({ kind: "drawing", picture: lines(60, 1, 59) }, { mode: "up", invert: true }),
      message(
        { kind: "frames", frames: [lines(44, 1), lines(44, 2)] },
        { mode: "animation", speed: 8 },
      ),
    ],
  };

  it("survives writing and reading", () => {
    const json = JSON.stringify(writePackage([badge], [{ name: "heart", picture: heart }]));
    const { badges, cliparts } = readFile(json, "x.json");
    expect(badges[0]!.name).toBe("Test");
    badges[0]!.messages.forEach((item, i) => {
      const { id: _, ...expected } = badge.messages[i]!;
      expect(item).toEqual(expected);
    });
    expect(sameBitmap(cliparts[0]!.picture, heart)).toBe(true);
  });

  it("fits into a link", async () => {
    const link = await packLink(badge);
    expect(link).toMatch(/^[\w-]+$/);
    expect(link.length).toBeLessThan(400);
    expect(findCode(`https://example.org/badge/#/import/${link}`)).toBe(link);
    expect((await unpackLink(link)).badges[0]!.messages).toHaveLength(3);
  });

  it("rejects what it does not know", async () => {
    const bad = [
      "",
      "null",
      "5",
      "{}",
      "[]",
      "[[1,2]]",
      '{"messages":[]}',
      '{"messages":[{"text":["zz"]}]}',
      '{"app":"badgemagic","version":3}',
      '{"app":"badgemagic","version":2,"badges":[{"messages":[{"picture":"12"}]}]}',
      '{"app":"badgemagic","version":2,"badges":[{"messages":[{"frames":[]}]}]}',
      JSON.stringify({
        app: "badgemagic",
        version: 2,
        badges: [{ messages: Array(9).fill({ text: "" }) }],
      }),
    ];
    for (const text of bad) expect(() => readFile(text, "x"), text).toThrow(FormatError);
    for (const code of ["!!", "AAAA", "BMQR1:AAAA", ""])
      await expect(unpackLink(code), code).rejects.toThrow(FormatError);
    expect(findCode("https://example.org")).toBeUndefined();
  });

  it("stops at packed data that grows too large", async () => {
    const bomb = `BMQR1:${gzipSync(Buffer.alloc(20_000_000)).toString("base64url")}`;
    await expect(unpackLink(bomb)).rejects.toThrow("Too large");
  });

  it("repairs a wrong number of pictures and odd values", () => {
    const json = {
      app: "badgemagic",
      version: 2,
      badges: [
        {
          messages: [
            { text: `${INLAY}${INLAY}`, inlays: ["7ff"], mode: "spin", speed: 99, font: 3 },
          ],
        },
      ],
    };
    const [item] = readPackage(json).badges[0]!.messages;
    expect(item).toMatchObject({ mode: "left", speed: 4, content: { font: "bold" } });
    expect(item!.content.kind === "text" && item!.content.inlays).toHaveLength(2);
  });
});
