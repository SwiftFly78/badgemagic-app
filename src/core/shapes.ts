import { type Bitmap, type Box, blank, getPixel, plot, widthOf } from "./bitmap";

export interface Point {
  x: number;
  y: number;
}

export type Shape = "line" | "rectangle" | "ellipse" | "triangle" | "diamond" | "heart" | "star";

export function boxOf(a: Point, b: Point): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x) + 1,
    height: Math.abs(a.y - b.y) + 1,
  };
}

/** All pixels between two points, both included. */
export function linePoints(a: Point, b: Point): Point[] {
  const points: Point[] = [];
  const dx = Math.abs(b.x - a.x);
  const dy = -Math.abs(b.y - a.y);
  const sx = a.x < b.x ? 1 : -1;
  const sy = a.y < b.y ? 1 : -1;
  let { x, y } = a;
  let error = dx + dy;
  for (;;) {
    points.push({ x, y });
    if (x === b.x && y === b.y) return points;
    const twice = 2 * error;
    if (twice >= dy) {
      error += dy;
      x += sx;
    }
    if (twice <= dx) {
      error += dx;
      y += sy;
    }
  }
}

/** Draws the left edge and its mirror image, so both halves always look the same. */
function mirrored(
  box: Box,
  leftEdge: Point[],
  filled: boolean,
  size: Bitmap,
  closed: boolean,
): Bitmap {
  const mask = blank(widthOf(size), size.height);
  const right = 2 * box.x + box.width - 1;
  const outer = new Map<number, number>();
  for (const { x, y } of leftEdge) {
    plot(mask, x, y, true);
    plot(mask, right - x, y, true);
    outer.set(y, Math.min(outer.get(y) ?? x, x));
  }
  const bottom = box.y + box.height - 1;
  for (const [y, x] of outer)
    if (filled || (closed && y === bottom))
      for (let i = x; i <= right - x; i++) plot(mask, i, y, true);
  return mask;
}

/** Fills each pixel whose center is inside, the outline is what has an outside neighbor. */
function implicit(
  box: Box,
  filled: boolean,
  size: Bitmap,
  inside: (u: number, v: number) => boolean,
): Bitmap {
  const mask = blank(widthOf(size), size.height);
  const hit = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < box.width &&
    y < box.height &&
    inside(((x + 0.5) / box.width) * 2 - 1, ((y + 0.5) / box.height) * 2 - 1);
  for (let x = 0; x < box.width; x++)
    for (let y = 0; y < box.height; y++) {
      if (!hit(x, y)) continue;
      const edge = !hit(x - 1, y) || !hit(x + 1, y) || !hit(x, y - 1) || !hit(x, y + 1);
      if (filled || edge) plot(mask, box.x + x, box.y + y, true);
    }
  return mask;
}

/** Draws a shape into an empty picture of the same size as `size`. */
export function drawShape(
  shape: Shape,
  from: Point,
  to: Point,
  filled: boolean,
  size: Bitmap,
): Bitmap {
  const box = boxOf(from, to);
  const bottom = box.y + box.height - 1;
  const top = { x: box.x + Math.floor((box.width - 1) / 2), y: box.y };
  switch (shape) {
    case "line": {
      const mask = blank(widthOf(size), size.height);
      for (const { x, y } of linePoints(from, to)) plot(mask, x, y, true);
      return mask;
    }
    case "rectangle": {
      const mask = blank(widthOf(size), size.height);
      for (let x = box.x; x < box.x + box.width; x++)
        for (let y = box.y; y <= bottom; y++) {
          const edge = x === box.x || x === box.x + box.width - 1 || y === box.y || y === bottom;
          if (filled || edge) plot(mask, x, y, true);
        }
      return mask;
    }
    case "triangle":
      return mirrored(box, linePoints(top, { x: box.x, y: bottom }), filled, size, true);
    case "diamond": {
      const upper = linePoints(top, {
        x: box.x,
        y: box.y + Math.floor((box.height - 1) / 2),
      });
      const lower = upper.map(({ x, y }) => ({ x, y: box.y + bottom - y }));
      return mirrored(box, [...upper, ...lower], filled, size, false);
    }
    case "ellipse":
      return implicit(box, filled, size, (u, v) => u * u + v * v <= 1);
    case "heart":
      return implicit(box, filled, size, (u, v) => {
        const x = Math.abs(u);
        const y = (v + 1) / 2;
        const isTip = x < 1.5 / box.width;
        return y >= 1.14 * (x - 0.5) ** 2 && (isTip || y <= 1.0001 - 0.6 * x);
      });
    case "star":
      return star(box, filled, size);
  }
}

function star(box: Box, filled: boolean, size: Bitmap): Bitmap {
  const step = Math.PI / 5;
  const corners = [1, 0.42, 1, 0.42, 1, 0.42].map((radius, i) => {
    const u = (radius * Math.sin(i * step)) / Math.sin(2 * step);
    const v = (1 - radius * Math.cos(i * step)) / (1 + Math.cos(step));
    return {
      x: box.x + Math.floor(((1 - u) / 2) * (box.width - 1) + 0.4),
      y: box.y + Math.round(v * (box.height - 1)),
    };
  });
  const mask = blank(widthOf(size), size.height);
  const right = 2 * box.x + box.width - 1;
  corners.slice(1).forEach((corner, i) => {
    for (const { x, y } of linePoints(corners[i]!, corner)) {
      plot(mask, x, y, true);
      plot(mask, right - x, y, true);
    }
  });
  if (filled) {
    const middle = box.x + Math.floor((box.width - 1) / 2);
    for (let y = box.y; y < box.y + box.height; y++) {
      const drawn: number[] = [];
      for (let x = box.x; x <= middle; x++) if (getPixel(mask, x, y)) drawn.push(x);
      // Below the inner corner the star has two legs.
      const last = y <= corners[5]!.y ? middle : drawn.at(-1)!;
      for (let x = drawn[0] ?? last + 1; x <= last; x++) {
        plot(mask, x, y, true);
        plot(mask, right - x, y, true);
      }
    }
  }
  return mask;
}

/** The connected area of equal pixels around a point. */
export function floodMask(bitmap: Bitmap, start: Point): Bitmap {
  const mask = blank(widthOf(bitmap), bitmap.height);
  const target = getPixel(bitmap, start.x, start.y);
  const queue = [start];
  for (let next = queue.pop(); next; next = queue.pop()) {
    const { x, y } = next;
    if (x < 0 || y < 0 || x >= widthOf(bitmap) || y >= bitmap.height) continue;
    if (getPixel(mask, x, y) || getPixel(bitmap, x, y) !== target) continue;
    plot(mask, x, y, true);
    queue.push({ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 });
  }
  return mask;
}
