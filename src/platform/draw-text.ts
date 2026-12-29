import { type Bitmap, COLS, ROWS, trimSides } from "~/core/bitmap";
import { pictureOfEmoji } from "~/core/cliparts";
import type { Font } from "~/core/fonts";
import { bestThreshold, scale, toBitmap, toGray } from "~/core/image";
import type { Extras } from "~/core/text";

const DETAIL = 8;
const FAMILY = 'system-ui, "Noto Sans", sans-serif';
const EMOJI_FAMILY = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

/** The highest and the lowest signs of a script, so all words get the same size. */
const SAMPLES: [RegExp, string][] = [
  [/\p{Script=Devanagari}/u, "र्कि कूँ"],
  [/\p{Script=Bengali}/u, "র্কি কূঁ"],
  [/\p{Script=Arabic}/u, "لأ جيم"],
  [/\p{Script=Hebrew}/u, "שלך"],
  [/\p{Script=Thai}/u, "ที่ปู"],
  [/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u, "国語한"],
];

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function createContext(width: number, height: number): Context | null {
  const canvas =
    typeof OffscreenCanvas === "undefined"
      ? Object.assign(document.createElement("canvas"), { width, height })
      : new OffscreenCanvas(width, height);
  return canvas.getContext("2d", { willReadFrequently: true }) as Context | null;
}

let ruler: Context | null | undefined;

function measure(text: string, font: string): TextMetrics | undefined {
  ruler ??= createContext(1, 1);
  if (!ruler) return undefined;
  ruler.font = font;
  return ruler.measureText(text);
}

/** Size and position of the text so that it uses the rows of the display well. */
function placeOf(
  text: string,
  family: string,
  font: Font,
): { size: number; baseline: number } | null {
  const sample = /\p{Extended_Pictographic}/u.test(text)
    ? "😀"
    : SAMPLES.find(([pattern]) => pattern.test(text))?.[1];
  const box = measure(sample ?? "H", `100px ${family}`);
  if (!box) return null;
  const up = box.actualBoundingBoxAscent;
  const height = up + (sample ? box.actualBoundingBoxDescent : 0);
  if (!(height > 0)) return null;
  const rows = sample ? ROWS : font.capitals;
  return {
    size: (100 * rows * DETAIL) / height,
    baseline: (sample ? (up / height) * ROWS : font.baseline) * DETAIL,
  };
}

function draw(text: string, font: Font): Bitmap | null {
  const emoji = /\p{Extended_Pictographic}/u.test(text);
  const family = emoji ? EMOJI_FAMILY : FAMILY;
  const place = placeOf(text, family, font);
  if (!place) return null;
  const style = `${emoji ? "" : "500 "}${place.size}px ${family}`;
  const box = measure(text, style)!;
  const left = Math.ceil(box.actualBoundingBoxLeft);
  const width = left + Math.ceil(box.actualBoundingBoxRight);
  if (width <= 0 || width > 100 * COLS * DETAIL) return null;
  const columns = Math.ceil(width / DETAIL);
  const context = createContext(columns * DETAIL, ROWS * DETAIL);
  if (!context) return null;
  context.font = style;
  context.fillStyle = "#fff";
  context.fillText(text, left, place.baseline);
  const { height, data } = context.getImageData(0, 0, columns * DETAIL, ROWS * DETAIL);
  const gray = toGray({ width: columns * DETAIL, height, data }, false);
  const small = scale(gray, { x: 0, y: 0, width: columns * DETAIL, height }, columns, ROWS);
  return trimSides(toBitmap(small, emoji ? bestThreshold(small) : 0.42));
}

const drawn = new Map<string, Bitmap | null>();

/** Characters without a pixel font come from the fonts of the system. */
export const extras: Extras = {
  emoji: pictureOfEmoji,
  draw(text, font) {
    const key = `${font.capitals} ${text}`;
    let picture = drawn.get(key);
    if (picture === undefined) {
      if (drawn.size > 500) drawn.clear();
      picture = draw(text, font);
      drawn.set(key, picture);
    }
    return picture;
  },
};
