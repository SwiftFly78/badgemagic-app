import { COLS, ROWS } from "~/core/bitmap";
import type { LedColor } from "~/storage/settings";

export const LED_HEX: Record<LedColor, string> = {
  red: "#ff3d33",
  orange: "#ff8a1f",
  yellow: "#ffc91a",
  green: "#3fdc55",
  blue: "#4a93ff",
  pink: "#ff66b8",
  white: "#f3f6ff",
};

interface Sprites {
  size: number;
  on: HTMLCanvasElement;
  off: HTMLCanvasElement;
}

const cache = new Map<string, Sprites>();

function sprite(size: number, draw: (context: CanvasRenderingContext2D) => void) {
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const context = canvas.getContext("2d");
  if (context) draw(context);
  return canvas;
}

function dot(context: CanvasRenderingContext2D, center: number, radius: number, fill: string) {
  context.fillStyle = fill;
  context.beginPath();
  context.arc(center, center, radius, 0, 2 * Math.PI);
  context.fill();
}

/** Prepared pictures of a lit and a dark LED, painting them is much faster than circles. */
function spritesFor(pitch: number, color: string, glows: boolean): Sprites {
  const key = `${pitch} ${color} ${glows}`;
  let sprites = cache.get(key);
  if (sprites) return sprites;
  if (cache.size > 60) cache.clear();
  const size = glows ? pitch * 3 : pitch;
  const center = size / 2;
  sprites = {
    size,
    on: sprite(size, (context) => {
      if (glows) {
        const glow = context.createRadialGradient(center, center, 0, center, center, pitch * 1.3);
        glow.addColorStop(0, `${color}55`);
        glow.addColorStop(1, `${color}00`);
        context.fillStyle = glow;
        context.fillRect(0, 0, size, size);
      }
      dot(context, center, pitch * 0.43, color);
      dot(context, center, pitch * 0.2, "#ffffff59");
    }),
    off: sprite(size, (context) => dot(context, center, pitch * 0.33, "#ffffff17")),
  };
  cache.set(key, sprites);
  return sprites;
}

export interface LedView {
  /** Size of one LED with its gap, in pixels of the canvas. */
  pitch: number;
  color: string;
  /** The first column and the number of columns to paint. */
  from?: number;
  cols?: number;
  /** Where the first column of the picture is, also when it is not painted. */
  left?: number;
  top?: number;
  glows?: boolean;
}

export function paintLeds(
  context: CanvasRenderingContext2D,
  columns: ArrayLike<number>,
  { pitch, color, from = 0, cols = COLS, left = 0, top = 0, glows = true }: LedView,
): void {
  const { on, off, size } = spritesFor(pitch, color, glows);
  const shift = (pitch - size) / 2;
  for (const lit of [false, true])
    for (let x = from; x < from + cols; x++) {
      const column = columns[x] ?? 0;
      for (let y = 0; y < ROWS; y++)
        if (!!((column >> y) & 1) === lit)
          context.drawImage(lit ? on : off, left + x * pitch + shift, top + y * pitch + shift);
    }
}
