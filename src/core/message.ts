import {
  type Bitmap,
  blank,
  COLS,
  combine,
  concat,
  invert,
  isEmpty,
  resize,
  slice,
  trimSides,
  widthOf,
} from "./bitmap";
import { type Extras, type Layout, layoutText, type TextSource } from "./text";

/** In the order of the numbers the badge uses. */
export const MODES = [
  "left",
  "right",
  "up",
  "down",
  "fixed",
  "animation",
  "snowflake",
  "picture",
  "laser",
] as const;
export type Mode = (typeof MODES)[number];

export const SPEEDS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export type Speed = (typeof SPEEDS)[number];

export const MAX_MESSAGES = 8;

export type TextContent = TextSource & { kind: "text" };
export interface DrawingContent {
  kind: "drawing";
  picture: Bitmap;
}
export interface FramesContent {
  kind: "frames";
  frames: Bitmap[];
}
export type Content = TextContent | DrawingContent | FramesContent;

export interface Message {
  id: string;
  content: Content;
  mode: Mode;
  speed: Speed;
  flash: boolean;
  marquee: boolean;
  invert: boolean;
}

export interface Badge {
  id: string;
  name: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

/** Scrolling moves one long strip, everything else shows pages. */
export function isPaged(mode: Mode): boolean {
  return mode !== "left" && mode !== "right";
}

function drawingPages(picture: Bitmap): Bitmap[] {
  const room = COLS - widthOf(picture);
  if (room <= 0) return slice(picture);
  return [combine(blank(COLS), picture, Math.floor(room / 2), 0)];
}

function invertStrip(strip: Bitmap): Bitmap {
  const ink = trimSides(strip);
  return widthOf(ink) ? invert(concat([blank(1), ink, blank(1)])) : ink;
}

/** The pages of a message, or a single strip for scrolling modes. */
export function layoutMessage(message: Message, extras?: Extras): Layout {
  const { content, mode } = message;
  const paged = isPaged(mode);
  let layout: Layout;
  if (content.kind === "text") layout = layoutText(content, paged, extras);
  else if (content.kind === "drawing")
    layout = { pages: paged ? drawingPages(content.picture) : [content.picture], missing: [] };
  else {
    const frames = content.frames.map((frame) => resize(frame, COLS));
    layout = { pages: paged ? frames : [concat(frames)], missing: [] };
  }
  if (!message.invert) return layout;
  return { ...layout, pages: layout.pages.map(paged ? invert : invertStrip) };
}

export function isBlankMessage(message: Message): boolean {
  const { content } = message;
  if (content.kind === "text") return !content.text.trim();
  return (content.kind === "frames" ? content.frames : [content.picture]).every(isEmpty);
}
