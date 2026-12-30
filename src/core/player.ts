import { COLS, ROWS } from "./bitmap";
import type { Encoded } from "./encode";
import { type Mode, SPEEDS, type Speed } from "./message";

/** Plays messages like the open firmware does (src/animation.c in badgemagic-firmware). */

const FULL = (1 << ROWS) - 1;
const HALF = COLS / 2;
const FLASH_MS = 500;
const MARQUEE_MS = 100;

const STEPS_PER_PAGE: Record<Exclude<Mode, "left" | "right">, number> = {
  up: 3 * ROWS,
  down: 3 * ROWS,
  fixed: COLS,
  animation: 5,
  snowflake: 6 * ROWS,
  picture: COLS,
  laser: 3 * COLS,
};

export function stepMs(speed: Speed): number {
  return 200 - 25 * (speed - 1);
}

export function frameMs(speed: Speed): number {
  return stepMs(speed) * STEPS_PER_PAGE.animation;
}

/** The speed that shows frames about as long as wanted. */
export function speedFor(ms: number): Speed {
  const distance = (speed: Speed) => Math.abs(frameMs(speed) - ms);
  return SPEEDS.reduce((best, speed) => (distance(speed) < distance(best) ? speed : best));
}

export function pageCount({ columns }: Encoded): number {
  return Math.ceil(columns.length / COLS);
}

export function stepCount(encoded: Encoded): number {
  const { mode, columns } = encoded;
  if (mode === "left" || mode === "right") return columns.length + COLS;
  return pageCount(encoded) * STEPS_PER_PAGE[mode] + (mode === "picture" ? HALF : 0);
}

export function durationMs(encoded: Encoded): number {
  return stepCount(encoded) * stepMs(encoded.speed);
}

const mod = (a: number, b: number) => ((a % b) + b) % b;

function offsetOf(encoded: Encoded): number {
  if (pageCount(encoded) > 1) return 0;
  const width = encoded.columns.findLastIndex((column) => column !== 0) + 1;
  return Math.floor((COLS - width) / 2);
}

type Page = (x: number) => number;

function pageOf(encoded: Encoded, index: number, offset = offsetOf(encoded)): Page {
  const { columns } = encoded;
  return (x) => (x < offset || x >= COLS ? 0 : (columns[index * COLS + x - offset] ?? 0));
}

/** Moves the bits from `from` up to `to` apart, so there is an empty row after each. */
function spread(column: number, from: number, to: number): number {
  let result = 0;
  let target = from;
  for (let y = 0; y < ROWS; y++) {
    if (y < from) result |= column & (1 << y);
    else {
      result |= ((column >> y) & 1) << target;
      target += y < to ? 2 : 1;
    }
  }
  return result;
}

function snowflake(column: number, step: number): number {
  if (step < ROWS) return spread(column, 0, ROWS) >> (2 * ROWS - step);
  if (step < 2 * ROWS) return spread(column, 0, 2 * ROWS - step) >> (2 * ROWS - step);
  if (step <= 4 * ROWS) return column;
  const y = 5 * ROWS - step;
  return y > 0 ? spread(column, y, ROWS) : spread(column, 0, ROWS) << -y;
}

/** The display opens from the middle, its edges are lit. */
function curtain(x: number, range: number, inside: number, outside: number): number {
  if (x >= HALF - range && x < HALF + range) return inside;
  const edge = range + 1 < HALF && (x === HALF - range - 1 || x === HALF + range);
  return edge ? FULL : outside;
}

export function drawStep(encoded: Encoded, step: number): Uint16Array {
  const { mode, columns } = encoded;
  const frame = new Uint16Array(COLS);
  const fill = (column: (x: number) => number) => {
    for (let x = 0; x < COLS; x++) frame[x] = column(x) & FULL;
    return frame;
  };
  if (!columns.length) return frame;
  const total = stepCount(encoded);
  if (mode === "left" || mode === "right") {
    const start = mod(mode === "left" ? step : -step, total) - COLS;
    return fill((x) => columns[start + x] ?? 0);
  }
  const position = mod(mode === "down" ? -step : step, total);
  const perPage = STEPS_PER_PAGE[mode];
  const index = Math.floor(position / perPage);
  const at = position % perPage;
  switch (mode) {
    case "up":
    case "down": {
      const page = pageOf(encoded, index);
      if (at < ROWS) return fill((x) => page(x) << (ROWS - at));
      return fill((x) => page(x) >> Math.max(0, at - 2 * ROWS));
    }
    case "fixed":
    case "animation":
      return fill(pageOf(encoded, index));
    case "snowflake": {
      const page = pageOf(encoded, index);
      return fill((x) => snowflake(page(x), at));
    }
    case "laser": {
      const page = pageOf(encoded, index);
      if (at >= 2 * COLS) return fill((x) => (x < at - 2 * COLS ? 0 : page(x)));
      return fill((x) => page(Math.min(x, at)));
    }
    case "picture": {
      const last = pageCount(encoded);
      const before = index > 0 ? pageOf(encoded, index - 1) : () => 0;
      if (index === last) return fill((x) => curtain(x, at + 1, 0, before(x)));
      if (at > HALF) return fill(pageOf(encoded, index));
      const page = pageOf(encoded, index, 0);
      return fill((x) => curtain(x, at, page(x), before(x)));
    }
  }
}

/** Lights running around the edge. */
function drawMarquee(frame: Uint16Array, step: number): void {
  const pattern = 0b000100010001;
  for (let x = 1; x < COLS - 1; x++) {
    const top = mod(step + x, 4) === 0 ? 1 : 0;
    const bottom = mod(-step + x - 2, 4) === 0 ? 1 << (ROWS - 1) : 0;
    frame[x] = (frame[x]! & ~(1 | (1 << (ROWS - 1)))) | top | bottom;
  }
  frame[0] = (pattern << (step % 4)) & FULL;
  frame[COLS - 1] = pattern >> ((step + 3) % 4);
}

export interface Picture {
  columns: Uint16Array;
  /** Milliseconds. */
  duration: number;
}

/** Everything the display shows, equal pictures are joined. */
export function filmOf(messages: readonly Encoded[], maxPictures: number): Picture[] {
  const total = totalMs(messages);
  const film: Picture[] = [];
  let start = 0;
  for (const message of messages) {
    const length = durationMs(message);
    const step = stepMs(message.speed);
    const natural = message.marquee ? Math.min(step, MARQUEE_MS) : step;
    const tick = Math.max(natural, total / maxPictures);
    for (let time = 0; time < length; time += tick) {
      const { columns } = showAt(messages, start + time);
      const duration = Math.min(tick, length - time);
      const last = film.at(-1);
      if (last?.columns.every((column, x) => column === columns[x])) last.duration += duration;
      else film.push({ columns, duration });
    }
    start += length;
  }
  return film;
}

export interface Shown {
  columns: Uint16Array;
  /** Which message is playing. */
  index: number;
}

export function totalMs(messages: readonly Encoded[]): number {
  return messages.reduce((sum, message) => sum + durationMs(message), 0);
}

/** The display after some time, all messages play in turn. */
export function showAt(messages: readonly Encoded[], ms: number): Shown {
  const total = totalMs(messages);
  if (!total) return { columns: new Uint16Array(COLS), index: 0 };
  let rest = mod(ms, total);
  let index = 0;
  while (index < messages.length - 1 && rest >= durationMs(messages[index]!)) {
    rest -= durationMs(messages[index]!);
    index++;
  }
  const message = messages[index]!;
  const hidden = message.flash && Math.floor(ms / FLASH_MS) % 2 === 1;
  const columns = hidden
    ? new Uint16Array(COLS)
    : drawStep(message, Math.floor(rest / stepMs(message.speed)));
  if (message.marquee) drawMarquee(columns, Math.floor(ms / MARQUEE_MS));
  return { columns, index };
}

/** A moment that represents the message well, for still thumbnails. */
export function posterStep(message: Encoded): number {
  switch (message.mode) {
    case "left":
      return message.columns.length < COLS
        ? COLS - Math.floor((COLS - message.columns.length) / 2)
        : COLS;
    case "right":
      return message.columns.length < COLS
        ? message.columns.length + Math.floor((COLS - message.columns.length) / 2)
        : message.columns.length;
    case "up":
      return ROWS;
    case "down":
      return 2 * ROWS - 5;
    case "snowflake":
      return 2 * ROWS;
    case "picture":
      return HALF + 1;
    case "laser":
      return COLS;
    case "animation":
      return fullestPage(message) * STEPS_PER_PAGE.animation;
    default:
      return 0;
  }
}

function fullestPage({ columns }: Encoded): number {
  const lights: number[] = [];
  columns.forEach((column, x) => {
    const page = Math.floor(x / COLS);
    for (let rest = column; rest; rest &= rest - 1) lights[page] = (lights[page] ?? 0) + 1;
  });
  const most = Math.max(0, ...lights.filter(Boolean));
  return Math.max(0, lights.indexOf(most));
}
