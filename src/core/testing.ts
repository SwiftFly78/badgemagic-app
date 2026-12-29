import { type Bitmap, blank, fromColumns, toRows } from "./bitmap";
import type { Content, Message } from "./message";

export function message(content: Partial<Content> | string, more: Partial<Message> = {}): Message {
  const base = { kind: "text", text: "", inlays: [], font: "bold", twoLines: false } as const;
  return {
    id: "1",
    content: (typeof content === "string"
      ? { ...base, text: content }
      : { ...(content.kind ? {} : base), ...content }) as Content,
    mode: "left",
    speed: 1,
    flash: false,
    marquee: false,
    invert: false,
    ...more,
  };
}

/** A page with lit columns at the given places. */
export function lines(width: number, ...at: number[]): Bitmap {
  const picture = blank(width);
  for (const x of at) picture.columns[x] = 0x7ff;
  return picture;
}

export function rowsOf(columns: Uint16Array): string[] {
  return toRows(fromColumns(columns));
}

export function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
