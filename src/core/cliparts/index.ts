import { type Bitmap, flip, fromRows, mirror, rotate } from "../bitmap";
import source from "./pictures";

export interface Clipart {
  /** Name of a built in picture, id of an own one. */
  id: string;
  picture: Bitmap;
}

export interface BuiltIn extends Clipart {
  category: string;
}

function parse(text: string): { pictures: BuiltIn[]; emojis: Map<string, Bitmap> } {
  const pictures: BuiltIn[] = [];
  const emojis = new Map<string, Bitmap>();
  let category = "";
  let head: string[] = [];
  let rows: string[] = [];
  const finish = () => {
    const [id, ...signs] = head;
    if (!id) return;
    const picture = fromRows(rows);
    pictures.push({ id, category, picture });
    for (const sign of signs) if (!emojis.has(plain(sign))) emojis.set(plain(sign), picture);
    head = [];
    rows = [];
  };
  for (const line of text.trim().split("\n")) {
    if (/^[.#]+$/.test(line)) rows.push(line);
    else {
      finish();
      if (line.startsWith("@")) category = line.slice(1);
      else head = line.split(" ");
    }
  }
  finish();
  return { pictures, emojis };
}

/** Without skin tone and without the sign that asks for a colored picture. */
function plain(emoji: string): string {
  return emoji.replace(/\uFE0F|[\u{1F3FB}-\u{1F3FF}]/gu, "");
}

const { pictures, emojis } = parse(source);

function derive(id: string, from: string, emoji: string, change: (bitmap: Bitmap) => Bitmap) {
  const { category, picture } = pictures.find((entry) => entry.id === from)!;
  const changed = change(picture);
  pictures.push({ id, category, picture: changed });
  emojis.set(emoji, changed);
}

derive("left", "right", "⬅", mirror);
derive("up", "left", "⬆", rotate);
derive("down", "right", "⬇", rotate);
derive("up-left", "up-right", "↖", mirror);
derive("down-right", "up-right", "↘", flip);
derive("down-left", "up-left", "↙", flip);

export const CLIPARTS: readonly BuiltIn[] = pictures;
export const CATEGORIES: readonly string[] = [...new Set(pictures.map(({ category }) => category))];

export function pictureOfEmoji(emoji: string): Bitmap | undefined {
  return emojis.get(plain(emoji));
}
