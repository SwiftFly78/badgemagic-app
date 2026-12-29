import { animationPresets } from "./animations";
import {
  type Bitmap,
  COLS,
  concat,
  crop,
  fromHex,
  fromRows,
  isEmpty,
  ROWS,
  resize,
  toBadgeHeight,
  toHex,
  trimSides,
  widthOf,
} from "./bitmap";
import { fromSegments } from "./encode";
import { FONTS, type FontId } from "./fonts";
import {
  type Badge,
  type Content,
  isPaged,
  MAX_MESSAGES,
  type Message,
  MODES,
  type Mode,
  SPEEDS,
  type Speed,
} from "./message";
import { INLAY } from "./text";

/** Reads and writes badges as files, links and QR codes, also those of Badge Magic 1.x. */

export type NewMessage = Omit<Message, "id">;
export interface NewBadge {
  name: string;
  messages: NewMessage[];
}
export interface NewClipart {
  name: string;
  picture: Bitmap;
}
export interface Package {
  badges: NewBadge[];
  cliparts: NewClipart[];
}

export class FormatError extends Error {
  override readonly name = "FormatError";
}

const APP = "badgemagic";
const VERSION = 2;
const MAX_COLUMNS = 8192;
const MAX_FRAMES = 400;
const MAX_TEXT = 4000;
const MAX_NAME = 80;
const MAX_UNPACKED = 4_000_000;
const OLD_QR = "BMQR1:";

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function readBitmap(value: unknown): Bitmap {
  if (typeof value !== "string" || value.length > 3 * MAX_COLUMNS)
    throw new FormatError("Not a picture");
  try {
    return fromHex(value);
  } catch {
    throw new FormatError("Not a picture");
  }
}

function readList<T>(value: unknown, max: number, read: (item: unknown) => T): T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max) throw new FormatError("Not a list");
  return value.map(read);
}

const readName = (value: unknown, fallback: string) =>
  (typeof value === "string" ? value.trim().slice(0, MAX_NAME) : "") || fallback;

function readContent(json: Json): Content {
  if (typeof json.text === "string") {
    const text = json.text.slice(0, MAX_TEXT);
    const inlays = readList(json.inlays, MAX_TEXT, readBitmap);
    const wanted = text.split(INLAY).length - 1;
    while (inlays.length < wanted) inlays.push(fromHex(""));
    return {
      kind: "text",
      text,
      inlays: inlays.slice(0, wanted),
      font: FONTS.find((font) => font === json.font) ?? ("bold" satisfies FontId),
      twoLines: json.twoLines === true,
    };
  }
  if (json.frames !== undefined) {
    const frames = readList(json.frames, MAX_FRAMES, readBitmap);
    if (!frames.length) throw new FormatError("No frames");
    return { kind: "frames", frames: frames.map((frame) => resize(frame, COLS)) };
  }
  return { kind: "drawing", picture: readBitmap(json.picture) };
}

function readMessage(value: unknown): NewMessage {
  if (!isObject(value)) throw new FormatError("Not a message");
  const effects = Array.isArray(value.effects) ? value.effects : [];
  return {
    content: readContent(value),
    mode: MODES.find((mode) => mode === value.mode) ?? "left",
    speed: SPEEDS.find((speed) => speed === value.speed) ?? 4,
    flash: effects.includes("flash"),
    marquee: effects.includes("marquee"),
    invert: effects.includes("invert"),
  };
}

function readBadge(value: unknown): NewBadge {
  if (!isObject(value)) throw new FormatError("Not a badge");
  const messages = readList(value.messages, MAX_MESSAGES, readMessage);
  if (!messages.length) throw new FormatError("No messages");
  return { name: readName(value.name, "Badge"), messages };
}

function writeMessage({ content, mode, speed, ...effects }: NewMessage): Json {
  const picture =
    content.kind === "text"
      ? {
          text: content.text,
          ...(content.inlays.length
            ? { inlays: content.inlays.map((inlay) => toHex(toBadgeHeight(inlay))) }
            : {}),
          font: content.font,
          ...(content.twoLines ? { twoLines: true } : {}),
        }
      : content.kind === "frames"
        ? { frames: content.frames.map(toHex) }
        : { picture: toHex(content.picture) };
  const active = (["flash", "marquee", "invert"] as const).filter((effect) => effects[effect]);
  return { ...picture, mode, speed, ...(active.length ? { effects: active } : {}) };
}

export function writePackage(
  badges: readonly Pick<Badge, "name" | "messages">[],
  cliparts: readonly NewClipart[] = [],
): Json {
  return {
    app: APP,
    version: VERSION,
    badges: badges.map(({ name, messages }) => ({ name, messages: messages.map(writeMessage) })),
    ...(cliparts.length
      ? {
          cliparts: cliparts.map(({ name, picture }) => ({
            name,
            picture: toHex(toBadgeHeight(picture)),
          })),
        }
      : {}),
  };
}

/** The animations of Badge Magic 1.x that were numbered from 9. */
const OLD_ANIMATIONS = [
  "muncher",
  "chevrons",
  "diamonds",
  "crumbling-hearts",
  "cupid",
  "footsteps",
  "kissing-fish",
  "falling-arrows",
  "emergency",
  "beating-hearts",
  "fireworks",
  "equalizer",
  "bicycle",
];

function oldNumber(value: unknown): number | undefined {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return undefined;
  const number = Number.parseInt(value, 16);
  return Number.isNaN(number) ? undefined : number;
}

/** Old pages were 48 columns wide, of which the badge shows 44. */
function readOldPicture(strip: Bitmap, mode: Mode): Content {
  if (!isPaged(mode)) return { kind: "drawing", picture: trimSides(strip) };
  if (widthOf(strip) <= 48) {
    const narrow = trimSides(strip);
    if (widthOf(narrow) <= COLS) return { kind: "drawing", picture: narrow };
    return { kind: "drawing", picture: resize(strip, COLS) };
  }
  const pages: Bitmap[] = [];
  for (let x = 0; x < widthOf(strip); x += 48)
    pages.push(crop(strip, { x, y: 0, width: COLS, height: ROWS }));
  while (pages.length > 1 && isEmpty(pages.at(-1)!)) pages.pop();
  if (mode === "animation" && pages.length > 1) return { kind: "frames", frames: pages };
  return { kind: "drawing", picture: concat(pages) };
}

function readOldMessage(value: unknown): NewMessage {
  if (!isObject(value) || !Array.isArray(value.text)) throw new FormatError("Not a message");
  const hex = value.text.join("");
  if (!/^[0-9a-f]*$/i.test(hex) || hex.length % 22 || hex.length > 22 * (MAX_COLUMNS / 8))
    throw new FormatError("Not a picture");
  const number = oldNumber(value.mode) ?? 0;
  const speed = ((oldNumber(value.speed) ?? 0x70) >> 4) + 1;
  const special =
    OLD_ANIMATIONS[(oldNumber(value.animationIndex) ?? number) - 9] ?? OLD_ANIMATIONS[number - 9];
  const preset = animationPresets().find(({ id }) => id === special);
  const mode: Mode = preset ? "animation" : (MODES[number] ?? "left");
  const strip = fromSegments(
    Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16)),
  );
  return {
    content: preset ? { kind: "frames", frames: preset.frames } : readOldPicture(strip, mode),
    mode,
    speed: SPEEDS.find((entry) => entry === speed) ?? (8 satisfies Speed),
    flash: value.flash === true,
    marquee: value.marquee === true,
    invert: false,
  };
}

function readOldBadge(json: Json, name: string): NewBadge {
  const list = Array.isArray(json.messages) ? json.messages : [json];
  const messages = readList(list, MAX_MESSAGES, readOldMessage);
  if (!messages.length) throw new FormatError("No messages");
  return { name, messages };
}

function isPixelRows(value: unknown): value is number[][] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 64 &&
    value.every(
      (row) =>
        Array.isArray(row) &&
        row.length === (value[0] as unknown[]).length &&
        row.length <= MAX_COLUMNS &&
        row.every((pixel) => pixel === 0 || pixel === 1),
    )
  );
}

/** Reads everything this app or Badge Magic 1.x has written. */
export function readPackage(json: unknown, name = "Badge"): Package {
  if (isPixelRows(json)) {
    const picture = trimSides(
      toBadgeHeight(fromRows(json.slice(0, ROWS).map((row) => row.join("")))),
    );
    return { badges: [], cliparts: [{ name, picture }] };
  }
  if (!isObject(json)) throw new FormatError("Unknown format");
  if (json.app === APP) {
    if (typeof json.version !== "number" || json.version > VERSION)
      throw new FormatError("Written by a newer version");
    return {
      badges: readList(json.badges, 10_000, readBadge),
      cliparts: readList(json.cliparts, 10_000, (item) => {
        if (!isObject(item)) throw new FormatError("Not a clipart");
        return { name: readName(item.name, ""), picture: trimSides(readBitmap(item.picture)) };
      }),
    };
  }
  if (isObject(json.badge))
    return { badges: [readOldBadge(json.badge, readName(json.name, name))], cliparts: [] };
  if (Array.isArray(json.messages) || Array.isArray(json.text))
    return { badges: [readOldBadge(json, name)], cliparts: [] };
  throw new FormatError("Unknown format");
}

export function readFile(text: string, fileName: string): Package {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new FormatError("Not a JSON file");
  }
  return readPackage(json, readName(fileName.replace(/\.[^.]*$/, ""), "Badge"));
}

async function convert(
  bytes: Uint8Array<ArrayBuffer>,
  stream: GenericTransformStream,
): Promise<Uint8Array> {
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(stream as ReadableWritablePair<Uint8Array, Uint8Array<ArrayBuffer>>)
    .getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_UNPACKED) {
      await reader.cancel();
      throw new FormatError("Too large");
    }
    chunks.push(value);
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  try {
    const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    throw new FormatError("Damaged code");
  }
}

/** The part of a link that carries a badge. */
export async function packLink(badge: Pick<Badge, "name" | "messages">): Promise<string> {
  const text = new TextEncoder().encode(JSON.stringify(writePackage([badge])));
  return toBase64Url(await convert(text, new CompressionStream("deflate-raw")));
}

/** Reads the end of a link or the content of a QR code of Badge Magic 1.x. */
export async function unpackLink(code: string): Promise<Package> {
  const old = code.startsWith(OLD_QR);
  const bytes = fromBase64Url(old ? code.slice(OLD_QR.length) : code);
  let json: unknown;
  try {
    const unpacked = await convert(bytes, new DecompressionStream(old ? "gzip" : "deflate-raw"));
    json = JSON.parse(new TextDecoder().decode(unpacked));
  } catch (error) {
    if (error instanceof FormatError) throw error;
    throw new FormatError("Damaged code");
  }
  return readPackage(json);
}

/** Finds the code in a scanned text, which may be a link or an old QR code. */
export function findCode(text: string): string | undefined {
  if (text.startsWith(OLD_QR)) return text;
  return /#\/import\/([\w-]+)/.exec(text)?.[1];
}
