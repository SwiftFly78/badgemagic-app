import { GifReader, GifWriter } from "omggif";
import { COLS, ROWS } from "./bitmap";
import type { Pixels } from "./image";
import type { Picture } from "./player";

export interface GifFrame extends Pixels {
  /** Milliseconds. */
  duration: number;
}

const MAX_PIXELS = 4_000_000;
const MAX_FRAMES = 400;

/** All frames as complete pictures. */
export function readGif(bytes: Uint8Array): GifFrame[] {
  const reader = new GifReader(bytes as Buffer);
  const { width, height } = reader;
  if (width * height > MAX_PIXELS) throw new Error("The GIF is too large");
  let canvas = new Uint8ClampedArray(width * height * 4);
  const frames: GifFrame[] = [];
  for (let i = 0; i < Math.min(reader.numFrames(), MAX_FRAMES); i++) {
    const info = reader.frameInfo(i);
    const before = info.disposal === 3 ? canvas.slice() : undefined;
    reader.decodeAndBlitFrameRGBA(i, canvas);
    // Like browsers do: frames without a usable time take 100 ms.
    const duration = info.delay > 1 ? info.delay * 10 : 100;
    frames.push({ width, height, data: canvas.slice(), duration });
    if (before) canvas = before;
    else if (info.disposal === 2)
      for (let y = info.y; y < info.y + info.height; y++)
        canvas.fill(0, (y * width + info.x) * 4, (y * width + info.x + info.width) * 4);
  }
  return frames;
}

/** Draws the display like a badge: round LEDs on a dark ground. */
export function writeGif(frames: readonly Picture[], color: string, size = 8): Uint8Array {
  const margin = size;
  const width = COLS * size + 2 * margin;
  const height = ROWS * size + 2 * margin;
  const rgb = Number.parseInt(color.replace("#", ""), 16);
  const mix = (part: number) =>
    [16, 8, 0].reduce((sum, bits) => {
      const channel = (rgb >> bits) & 0xff;
      return sum | (Math.round(0x12 + (channel - 0x12) * part) << bits);
    }, 0);
  const palette = [0x121214, 0x26262b, mix(0.45), mix(1)];
  const dot = Uint8Array.from({ length: size * size }, (_, i) => {
    const distance = Math.hypot((i % size) + 0.5 - size / 2, Math.floor(i / size) + 0.5 - size / 2);
    return distance < size * 0.4 ? 2 : distance < size * 0.49 ? 1 : 0;
  });
  const buffer = new Uint8Array(1024 + frames.length * (width * height * 1.5 + 1024));
  const writer = new GifWriter(buffer as Buffer, width, height, { loop: 0, palette });
  let time = 0;
  let written = 0;
  for (const { columns, duration } of frames) {
    // Times are stored in steps of 10 ms, the rest is carried over.
    time += duration / 10;
    const delay = Math.max(2, Math.round(time - written));
    written += delay;
    const pixels = new Uint8Array(width * height);
    for (let x = 0; x < COLS; x++)
      for (let y = 0; y < ROWS; y++) {
        const on = (columns[x]! >> y) & 1;
        for (let i = 0; i < dot.length; i++) {
          const part = dot[i]!;
          if (!part) continue;
          const at =
            (margin + y * size + Math.floor(i / size)) * width + margin + x * size + (i % size);
          pixels[at] = on ? part + 1 : part === 2 ? 1 : 0;
        }
      }
    writer.addFrame(0, 0, width, height, pixels as unknown as number[], { delay });
  }
  return buffer.slice(0, writer.end());
}
