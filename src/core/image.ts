import { type Bitmap, type Box, blank, COLS, crop, plot, ROWS, trimSides } from "./bitmap";

/** Brightness from 0 to 1 per pixel, row by row. */
export interface Gray {
  width: number;
  height: number;
  values: Float32Array;
}

export interface Pixels {
  width: number;
  height: number;
  /** RGBA, four bytes per pixel. */
  data: Uint8ClampedArray;
}

/** Bright pixels become lit. Transparent areas count as dark, or as bright when `inverted`. */
export function toGray({ width, height, data }: Pixels, inverted: boolean): Gray {
  const values = new Float32Array(width * height);
  for (let i = 0; i < values.length; i++) {
    const at = i * 4;
    const light = (0.299 * data[at]! + 0.587 * data[at + 1]! + 0.114 * data[at + 2]!) / 255;
    const alpha = data[at + 3]! / 255;
    values[i] = alpha * (inverted ? 1 - light : light);
  }
  return { width, height, values };
}

/** Dark drawings on a light or transparent ground have to be inverted to look right. */
export function looksInverted({ width, height, data }: Pixels): boolean {
  let border = 0;
  let borderCount = 0;
  let ink = 0;
  let inkCount = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const alpha = data[at + 3]! / 255;
      const light = (data[at]! + data[at + 1]! + data[at + 2]!) / 765;
      ink += light * alpha;
      inkCount += alpha;
      if (x && y && x < width - 1 && y < height - 1) continue;
      border += alpha > 0.5 ? light : 0;
      borderCount++;
    }
  if (borderCount && border / borderCount > 0.55) return true;
  return inkCount < width * height * 0.95 && inkCount > 0 && ink / inkCount < 0.45;
}

/** Averages the covered area, so thin lines survive as gray. */
export function scale(gray: Gray, box: Box, width: number, height: number): Gray {
  const values = new Float32Array(width * height);
  const stepX = box.width / width;
  const stepY = box.height / height;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const left = box.x + x * stepX;
      const top = box.y + y * stepY;
      let sum = 0;
      let area = 0;
      for (let v = Math.floor(top); v < top + stepY; v++)
        for (let u = Math.floor(left); u < left + stepX; u++) {
          const part =
            (Math.min(u + 1, left + stepX) - Math.max(u, left)) *
            (Math.min(v + 1, top + stepY) - Math.max(v, top));
          if (part <= 0) continue;
          area += part;
          if (u >= 0 && v >= 0 && u < gray.width && v < gray.height)
            sum += part * gray.values[v * gray.width + u]!;
        }
      values[y * width + x] = area ? sum / area : 0;
    }
  return { width, height, values };
}

/** The box around everything that is brighter than the ground. */
export function contentBox({ width, height, values }: Gray): Box {
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (values[y * width + x]! < 0.15) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  if (right < 0) return { x: 0, y: 0, width, height };
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** The level that separates dark and bright best (Otsu). */
export function bestThreshold({ values }: Gray): number {
  const bins = new Array<number>(64).fill(0);
  for (const value of values) bins[Math.min(63, Math.floor(value * 64))]!++;
  const all = bins.reduce((sum, count, i) => sum + count * i, 0);
  let below = 0;
  let belowSum = 0;
  let best = -1;
  const levels: number[] = [];
  bins.forEach((count, i) => {
    below += count;
    belowSum += count * i;
    const above = values.length - below;
    if (!below || !above) return;
    const distance = belowSum / below - (all - belowSum) / above;
    const spread = below * above * distance * distance;
    if (spread > best * 1.000001) {
      best = spread;
      levels.length = 0;
    }
    if (spread >= best * 0.999999) levels.push((i + 1) / 64);
  });
  if (!levels.length) return 0.5;
  return (levels[0]! + levels.at(-1)!) / 2;
}

export function toBitmap(gray: Gray, threshold: number, dither = false): Bitmap {
  const { width, height } = gray;
  const values = Float32Array.from(gray.values);
  const bitmap = blank(width, height);
  const add = (x: number, y: number, error: number) => {
    if (x >= 0 && x < width && y < height) values[y * width + x]! += error;
  };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const value = values[y * width + x]!;
      const on = value >= threshold;
      plot(bitmap, x, y, on);
      if (!dither) continue;
      const error = value - (on ? Math.min(1, 2 * threshold) : 0);
      add(x + 1, y, (error * 7) / 16);
      add(x - 1, y + 1, (error * 3) / 16);
      add(x, y + 1, (error * 5) / 16);
      add(x + 1, y + 1, error / 16);
    }
  return bitmap;
}

export interface Conversion {
  /** "fit" shows everything, "fill" covers the display and cuts off the rest. */
  size: "fit" | "fill";
  /** Which part stays when something is cut off, from 0 to 1. */
  position: number;
  /** From -1 to 1, higher values switch more lights on. */
  brightness: number;
  dither: boolean;
  /** Frames of an animation have to be exactly as big as the display. */
  framed: boolean;
}

const MAX_WIDTH = 1024;
/** With fewer rows it is no pixel art but a picture with big shapes. */
const MIN_ART_ROWS = 5;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

function isBlocky({ width, height, values }: Gray, size: number): boolean {
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const first = values[(y - (y % size)) * width + x - (x % size)]!;
      if (Math.abs(values[y * width + x]! - first) > 0.02) return false;
    }
  return true;
}

/** How much pixel art was enlarged, 1 for everything else. */
function blockSize(gray: Gray): number {
  const common = gcd(gray.width, gray.height);
  for (let size = common; size > 1; size--)
    if (common % size === 0 && isBlocky(gray, size)) return size;
  return 1;
}

function reduce(gray: Gray, size: number): Gray {
  const width = gray.width / size;
  const height = gray.height / size;
  const values = Float32Array.from(
    { length: width * height },
    (_, i) => gray.values[Math.floor(i / width) * size * gray.width + (i % width) * size]!,
  );
  return { width, height, values };
}

function around(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x, y, width: right - x, height: bottom - y };
}

const COVER = COLS / ROWS;

function cover(box: Box, position: number): Box {
  if (box.width / box.height > COVER) {
    const width = box.height * COVER;
    return { ...box, width, x: box.x + (box.width - width) * position };
  }
  const height = box.width / COVER;
  return { ...box, height, y: box.y + (box.height - height) * position };
}

/** Turns pictures into lights. Small pixel art keeps its pixels, the rest is scaled. */
export function convert(frames: readonly Gray[], options: Conversion): Bitmap[] {
  const { size, position, brightness, dither, framed } = options;
  const enlarged = frames.map(blockSize).reduce(gcd);
  const sharp = frames[0]!.height / enlarged < MIN_ART_ROWS ? 1 : enlarged;
  let small = frames.map((frame) => reduce(frame, sharp));
  const { width, height } = small[0]!;
  const exact = size === "fit" && height <= ROWS && (!framed || width <= COLS);
  if (!exact) {
    const content = around(small.map(contentBox));
    const box = size === "fill" ? cover(content, position) : content;
    const factor = framed
      ? Math.min(COLS / box.width, ROWS / box.height)
      : Math.min(MAX_WIDTH / box.width, ROWS / box.height);
    const target = (side: number) => Math.max(1, Math.round(side * factor));
    small = small.map((frame) => scale(frame, box, target(box.width), target(box.height)));
  }
  const all = Float32Array.from(small.flatMap(({ values }) => [...values]));
  const best = bestThreshold({ width: all.length, height: 1, values: all });
  const threshold = Math.max(0.02, Math.min(0.98, best - brightness / 2));
  return small.map((frame) => {
    const picture = toBitmap(frame, threshold, dither);
    const space = framed ? COLS - frame.width : 0;
    const fitted = crop(picture, {
      x: -Math.floor(space / 2),
      y: -Math.floor((ROWS - frame.height) / 2),
      width: framed ? COLS : frame.width,
      height: ROWS,
    });
    return framed ? fitted : trimSides(fitted);
  });
}
