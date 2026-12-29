import {
  type Bitmap,
  blank,
  COLS,
  centered,
  combine,
  concat,
  crop,
  fromColumns,
  fromRows,
  ROWS,
  toBadgeHeight,
  trimSides,
  widthOf,
} from "./bitmap";
import { type Font, type FontId, getFont } from "./fonts";

/** Stands for a picture inside of a text. */
export const INLAY = "\uFFFC";

const LETTER_GAP = 1;
const PICTURE_GAP = 2;
const LINE_GAP = 8;
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/;

export interface TextSource {
  text: string;
  /** The pictures for the INLAY characters, in the same order. */
  inlays: readonly Bitmap[];
  font: FontId;
  twoLines: boolean;
}

export interface Extras {
  /** Draws characters the pixel fonts do not have. */
  draw?: (text: string, font: Font) => Bitmap | null;
  /** Pictures that replace an emoji. */
  emoji?: (emoji: string) => Bitmap | undefined;
}

export interface Layout {
  pages: Bitmap[];
  /** Characters that cannot be shown. */
  missing: string[];
}

interface Word {
  glyphs: Bitmap[];
  /** Empty columns in front of the word. */
  before: number;
}

const MISSING = fromRows([
  ".....",
  "#####",
  "#...#",
  "#...#",
  "#...#",
  "#...#",
  "#...#",
  "#...#",
  "#...#",
  "#####",
  ".....",
]);

export function graphemes(text: string): string[] {
  if (typeof Intl === "undefined" || !Intl.Segmenter) return Array.from(text);
  return Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment);
}

function wordWidth({ glyphs }: Word): number {
  return glyphs.reduce((sum, glyph) => sum + widthOf(glyph) + LETTER_GAP, -LETTER_GAP);
}

function lineWidth(words: readonly Word[]): number {
  return words.reduce((sum, word, i) => sum + (i ? word.before : 0) + wordWidth(word), 0);
}

function join(pictures: readonly Bitmap[], gap: number): Bitmap {
  return concat(pictures.flatMap((picture, i) => (i ? [blank(gap), picture] : [picture])));
}

class Typesetter {
  readonly missing = new Set<string>();
  private inlay = 0;

  constructor(
    private readonly source: TextSource,
    private readonly font: Font,
    private readonly extras: Extras,
  ) {}

  private glyph(char: string): Bitmap | undefined {
    if (char === INLAY) {
      const picture = this.source.inlays[this.inlay++];
      return picture && trimSides(toBadgeHeight(picture));
    }
    const columns = this.font.glyph(char.normalize("NFC"));
    if (columns) return fromColumns(columns);
    return this.extras.emoji?.(char);
  }

  private drawn(text: string): Bitmap {
    // System fonts need all rows.
    const picture = this.source.twoLines ? null : this.extras.draw?.(text, this.font);
    if (picture && widthOf(picture)) return picture;
    for (const char of graphemes(text)) this.missing.add(char);
    return MISSING;
  }

  words(line: string): Word[] {
    const words: Word[] = [];
    let before = 0;
    let word: Word | undefined;
    let foreign = "";
    const flush = () => {
      if (foreign) word?.glyphs.push(this.drawn(foreign));
      foreign = "";
    };
    for (const char of graphemes(line)) {
      if (/^\s+$/.test(char)) {
        flush();
        word = undefined;
        before += (before ? 0 : LETTER_GAP) + this.font.space;
        continue;
      }
      if (!word) {
        word = { glyphs: [], before };
        words.push(word);
        before = 0;
      }
      const glyph = this.glyph(char);
      if (!glyph) {
        foreign += char;
        continue;
      }
      flush();
      if (widthOf(glyph)) word.glyphs.push(glyph);
    }
    flush();
    return words.filter(({ glyphs }) => glyphs.length);
  }

  draw(words: readonly Word[]): Bitmap {
    const ordered = RTL.test(this.source.text) ? words.toReversed() : words;
    return concat(
      ordered.flatMap((word, i) => [
        blank(i ? (ordered === words ? word.before : ordered[i - 1]!.before) : 0),
        join(word.glyphs, LETTER_GAP),
      ]),
    );
  }
}

/** Splits into lines, a word that is too long for one line is cut between two letters. */
function wrap(words: readonly Word[], width: number): Word[][] {
  const lines: Word[][] = [];
  let line: Word[] = [];
  for (let word of words) {
    if (line.length && lineWidth([...line, word]) > width) {
      lines.push(line);
      line = [];
    }
    while (word.glyphs.length > 1 && wordWidth(word) > width) {
      let count = 1;
      while (wordWidth({ ...word, glyphs: word.glyphs.slice(0, count + 1) }) <= width) count++;
      lines.push([{ ...word, glyphs: word.glyphs.slice(0, count) }]);
      word = { ...word, glyphs: word.glyphs.slice(count) };
    }
    line.push(word);
  }
  if (line.length) lines.push(line);
  return lines;
}

/** Splits the words into two lines of similar width. */
function balance(words: readonly Word[]): Word[][] {
  let best: Word[][] = [[...words]];
  let bestWidth = Number.POSITIVE_INFINITY;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i), words.slice(i)];
    const width = Math.max(...lines.map(lineWidth));
    if (width < bestWidth) {
      best = lines;
      bestWidth = width;
    }
  }
  return best;
}

type Align = "left" | "center" | "right";

function stack(upper: Bitmap, lower: Bitmap | undefined, align: Align): Bitmap {
  if (!lower) return upper;
  const width = Math.max(widthOf(upper), widthOf(lower));
  const place = (line: Bitmap) => {
    const room = width - widthOf(line);
    return align === "left" ? 0 : align === "right" ? room : Math.floor(room / 2);
  };
  // The rows of the tiny font: 3 to 7 for capitals, 8 for tails.
  const lifted = crop(upper, { x: 0, y: 3, width: widthOf(upper), height: ROWS });
  const lowered = {
    height: ROWS,
    columns: lower.columns.map((column) => (column << 3) & 0x7ff),
  };
  return combine(combine(blank(width), lifted, place(upper), 0), lowered, place(lower), 0);
}

/** A tail of the lower line would leave the display, so such letters move up by one row. */
function liftTails(words: readonly Word[]): Word[] {
  return words.map((word) => ({
    ...word,
    glyphs: word.glyphs.map((glyph) =>
      glyph.columns.some((column) => column >> 8)
        ? { ...glyph, columns: glyph.columns.map((column) => column >> 1) }
        : glyph,
    ),
  }));
}

function twoLinePictures(setter: Typesetter, source: TextSource, paged: boolean): Bitmap[] {
  const parts = source.text.split(INLAY);
  const inlays = source.inlays.map((inlay) => trimSides(toBadgeHeight(inlay)));
  const taken = inlays.reduce((sum, inlay) => sum + widthOf(inlay) + PICTURE_GAP, 0);
  const room = paged ? (COLS - taken >= 16 ? COLS - taken : COLS) : Number.POSITIVE_INFINITY;
  return parts.flatMap((part, i) => {
    const align: Align = i > 0 ? "left" : inlays.length ? "right" : "center";
    const typed = part.replace(/^\n+|\n+$/g, "").split("\n");
    let lines = typed.map((line) => setter.words(line));
    if (lines.length === 1) lines = balance(lines[0]!);
    if (lines.some((line) => lineWidth(line) > room))
      lines = (typed.length === 1 ? [lines.flat()] : lines).flatMap((line) => wrap(line, room));
    const pictures: Bitmap[] = [];
    for (let k = 0; k < lines.length; k += 2) {
      const lower = lines[k + 1];
      if (!lines[k]!.length && !lower?.length) continue;
      pictures.push(stack(setter.draw(lines[k]!), lower && setter.draw(liftTails(lower)), align));
    }
    const inlay = inlays[i];
    return inlay && i < parts.length - 1 ? [...pictures, inlay] : pictures;
  });
}

/** Puts as many pictures on each page as fit. */
function fillPages(pictures: readonly Bitmap[]): Bitmap[] {
  const pages: Bitmap[][] = [];
  for (const picture of pictures) {
    const page = pages.at(-1);
    if (page && widthOf(join([...page, picture], PICTURE_GAP)) <= COLS) page.push(picture);
    else pages.push([picture]);
  }
  return pages.map((page) => centered(join(page, PICTURE_GAP)));
}

/** Emojis are as high as both lines, so they stand beside them like other pictures. */
function takeEmojis(source: TextSource, font: Font, extras: Extras): TextSource {
  const inlays: Bitmap[] = [];
  let used = 0;
  const text = graphemes(source.text).map((char) => {
    const picture =
      char === INLAY
        ? source.inlays[used++]
        : font.glyph(char.normalize("NFC"))
          ? undefined
          : extras.emoji?.(char);
    if (!picture) return char;
    inlays.push(picture);
    return INLAY;
  });
  return { ...source, text: text.join(""), inlays };
}

/** One long strip for scrolling, or pages as wide as the display. */
export function layoutText(typed: TextSource, paged: boolean, extras: Extras = {}): Layout {
  const font = getFont(typed.twoLines ? "tiny" : typed.font);
  const source = typed.twoLines ? takeEmojis(typed, font, extras) : typed;
  const setter = new Typesetter(source, font, extras);
  let pages: Bitmap[];
  if (source.twoLines) {
    const pictures = twoLinePictures(setter, source, paged);
    pages = paged ? fillPages(pictures) : [join(pictures, PICTURE_GAP)];
  } else {
    const lines = source.text.replace(/\n+$/, "").split("\n");
    if (paged)
      pages = lines.flatMap((line) => {
        const wrapped = wrap(setter.words(line), COLS);
        return wrapped.length
          ? wrapped.map((words) => centered(setter.draw(words)))
          : [blank(COLS)];
      });
    else
      pages = [
        join(
          lines.map((line) => setter.draw(setter.words(line))),
          LINE_GAP,
        ),
      ];
  }
  if (!pages.length) pages = [blank(paged ? COLS : 0)];
  return { pages, missing: [...setter.missing] };
}
