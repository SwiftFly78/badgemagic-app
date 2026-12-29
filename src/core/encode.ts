import {
  type Bitmap,
  blank,
  COLS,
  centered,
  concat,
  isEmpty,
  ROWS,
  resize,
  sameBitmap,
  trimSides,
  widthOf,
} from "./bitmap";
import {
  isPaged,
  layoutMessage,
  MAX_MESSAGES,
  type Message,
  MODES,
  type Mode,
  type Speed,
} from "./message";
import type { Extras } from "./text";

/** What differs between the firmware of the manufacturer and the open one. */
export interface Profile {
  /** Columns from the start of one page to the next. */
  stride: 44 | 48;
  /** A single narrow page is centered by the badge itself. */
  centers: boolean;
}

export const ORIGINAL: Profile = { stride: 48, centers: true };
export const OPEN: Profile = { stride: 44, centers: true };

/** A message as the badge stores it. The width is a multiple of 8. */
export interface Encoded {
  columns: Uint16Array;
  mode: Mode;
  speed: Speed;
  flash: boolean;
  marquee: boolean;
}

export const HEADER_BYTES = 64;
/** Sending more can damage the badge. */
export const MAX_BYTES = 8192;

export const BRIGHTNESS = [25, 50, 75, 100] as const;
export type Brightness = (typeof BRIGHTNESS)[number];
const BRIGHTNESS_BYTE: Record<Brightness, number> = { 25: 0x40, 50: 0x20, 75: 0x10, 100: 0 };

function fillUp(bitmap: Bitmap): Bitmap {
  return resize(bitmap, Math.ceil(widthOf(bitmap) / 8) * 8);
}

function fillBothSides(bitmap: Bitmap): Bitmap {
  const room = (8 - (widthOf(bitmap) % 8)) % 8;
  return concat([blank(Math.floor(room / 2)), bitmap, blank(Math.ceil(room / 2))]);
}

function joinPages(pages: Bitmap[], mode: Mode, profile: Profile, compact: boolean): Bitmap {
  const [first] = pages;
  const ink = first && trimSides(first);
  const single =
    pages.length === 1 && profile.centers && sameBitmap(centered(first!), first!) ? ink : undefined;
  if (profile.stride === 48) {
    if (single && mode !== "animation") return fillBothSides(single);
    if (pages.length === 1 && mode !== "animation") return concat([blank(2), first!, blank(2)]);
    return concat(pages.flatMap((page) => [page, blank(4)]));
  }
  // The open firmware centers these two only for a part of the transition.
  const jumps = mode === "picture" || mode === "laser";
  if (single && !jumps && widthOf(single) <= COLS - 4) return fillUp(single);
  // It also plays the pages of "down" from the last to the first.
  const ordered = mode === "down" ? pages.toReversed() : pages;
  if (pages.length % 2 === 0) return concat(ordered);
  // An odd number of pages does not end at a multiple of 8, that would add an empty page.
  return concat(compact ? [...ordered, ordered.at(-1)!] : [...ordered, ...ordered]);
}

export function encodeMessage(
  message: Message,
  profile: Profile,
  extras?: Extras,
  compact = false,
): Encoded {
  const { pages } = layoutMessage(message, extras);
  const { mode, speed, flash, marquee } = message;
  let picture: Bitmap;
  if (pages.every(isEmpty)) picture = blank(0);
  else if (isPaged(mode)) picture = joinPages(pages, mode, profile, compact);
  else picture = fillUp(pages[0]!);
  return { columns: picture.columns, mode, speed, flash, marquee };
}

/** Encodes everything that has content. */
export function encodeMessages(
  messages: readonly Message[],
  profile: Profile,
  extras?: Extras,
): Encoded[] {
  const encode = (compact: boolean) =>
    messages
      .map((message) => encodeMessage(message, profile, extras, compact))
      .filter(({ columns }) => columns.length);
  const encoded = encode(false);
  return sizeOf(encoded) > MAX_BYTES ? encode(true) : encoded;
}

export function sizeOf(encoded: readonly Encoded[]): number {
  return encoded.reduce((sum, { columns }) => sum + (columns.length / 8) * ROWS, HEADER_BYTES);
}

/** Eight columns become 11 bytes, one per row, the left column is the highest bit. */
export function toSegments(columns: Uint16Array): Uint8Array {
  const count = Math.ceil(columns.length / 8);
  const bytes = new Uint8Array(count * ROWS);
  columns.forEach((column, x) => {
    for (let y = 0; y < ROWS; y++)
      if ((column >> y) & 1) bytes[Math.floor(x / 8) * ROWS + y]! |= 0x80 >> (x % 8);
  });
  return bytes;
}

export function fromSegments(bytes: Uint8Array): Bitmap {
  const picture = blank(Math.floor(bytes.length / ROWS) * 8);
  for (let x = 0; x < widthOf(picture); x++)
    for (let y = 0; y < ROWS; y++)
      if ((bytes[Math.floor(x / 8) * ROWS + y]! << (x % 8)) & 0x80) picture.columns[x]! |= 1 << y;
  return picture;
}

export class TooLargeError extends Error {
  override readonly name = "TooLargeError";
}

/** The bytes the badge expects: a header with settings and sizes, then all pictures. */
export function packTransfer(
  encoded: readonly Encoded[],
  now: Date,
  brightness: Brightness = 100,
): Uint8Array<ArrayBuffer> {
  if (encoded.length > MAX_MESSAGES) throw new TooLargeError("Too many messages");
  const size = sizeOf(encoded);
  if (size > MAX_BYTES) throw new TooLargeError(`${size} bytes, the limit is ${MAX_BYTES}`);
  const bytes = new Uint8Array(size);
  bytes.set([0x77, 0x61, 0x6e, 0x67, 0, BRIGHTNESS_BYTE[brightness]]);
  let offset = HEADER_BYTES;
  encoded.forEach(({ columns, mode, speed, flash, marquee }, i) => {
    if (flash) bytes[6]! |= 1 << i;
    if (marquee) bytes[7]! |= 1 << i;
    bytes[8 + i] = ((speed - 1) << 4) | MODES.indexOf(mode);
    const segments = toSegments(columns);
    const count = segments.length / ROWS;
    bytes[16 + 2 * i] = count >> 8;
    bytes[17 + 2 * i] = count & 0xff;
    bytes.set(segments, offset);
    offset += segments.length;
  });
  bytes.set(
    [
      now.getFullYear() & 0xff,
      now.getMonth() + 1,
      now.getDate(),
      now.getHours(),
      now.getMinutes(),
      now.getSeconds(),
    ],
    38,
  );
  return bytes;
}

/** Cuts into packets of the same size, the last one is filled with zeros. */
export function toPackets(bytes: Uint8Array, size: number): Uint8Array<ArrayBuffer>[] {
  return Array.from({ length: Math.ceil(bytes.length / size) }, (_, i) => {
    const packet = new Uint8Array(size);
    packet.set(bytes.subarray(i * size, (i + 1) * size));
    return packet;
  });
}
