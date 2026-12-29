export const ROWS = 11;
export const COLS = 44;

/** A one bit picture. Each number is one column, bit 0 is the top row. */
export interface Bitmap {
  readonly height: number;
  readonly columns: Uint16Array;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Combine = "replace" | "add" | "erase" | "toggle";

const rowMask = (height: number) => (1 << height) - 1;

export function blank(width: number, height = ROWS): Bitmap {
  return { height, columns: new Uint16Array(Math.max(0, width)) };
}

export function widthOf(bitmap: Bitmap): number {
  return bitmap.columns.length;
}

export function fromColumns(columns: ArrayLike<number>, height = ROWS): Bitmap {
  return { height, columns: Uint16Array.from(columns) };
}

export function getPixel({ columns, height }: Bitmap, x: number, y: number): boolean {
  if (x < 0 || y < 0 || y >= height || x >= columns.length) return false;
  return ((columns[x]! >> y) & 1) === 1;
}

/** Changes the bitmap in place. Pixels outside are ignored. */
export function plot({ columns, height }: Bitmap, x: number, y: number, on: boolean): void {
  if (x < 0 || y < 0 || y >= height || x >= columns.length) return;
  if (on) columns[x]! |= 1 << y;
  else columns[x]! &= ~(1 << y);
}

export function clone({ columns, height }: Bitmap): Bitmap {
  return { height, columns: columns.slice() };
}

/** Rows of text, every character except space, "." and "0" is a lit pixel. */
export function fromRows(rows: readonly string[]): Bitmap {
  const bitmap = blank(Math.max(0, ...rows.map((row) => row.length)), rows.length);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) plot(bitmap, x, y, !" .0".includes(row[x]!));
  });
  return bitmap;
}

export function toRows(bitmap: Bitmap, on = "#", off = "."): string[] {
  return Array.from({ length: bitmap.height }, (_, y) =>
    Array.from(bitmap.columns, (column) => ((column >> y) & 1 ? on : off)).join(""),
  );
}

export function isEmpty({ columns }: Bitmap): boolean {
  return columns.every((column) => column === 0);
}

export function sameBitmap(a: Bitmap, b: Bitmap): boolean {
  return (
    a.height === b.height &&
    a.columns.length === b.columns.length &&
    a.columns.every((column, x) => column === b.columns[x])
  );
}

export function countPixels({ columns }: Bitmap): number {
  let count = 0;
  for (let column of columns) for (; column; column &= column - 1) count++;
  return count;
}

export function inkBox({ columns, height }: Bitmap): Box | null {
  const first = columns.findIndex((column) => column !== 0);
  if (first < 0) return null;
  const last = columns.findLastIndex((column) => column !== 0);
  const all = columns.reduce((sum, column) => sum | column, 0);
  let top = 0;
  while (!((all >> top) & 1)) top++;
  let bottom = height - 1;
  while (!((all >> bottom) & 1)) bottom--;
  return { x: first, y: top, width: last - first + 1, height: bottom - top + 1 };
}

/** The box may reach over the edges, missing pixels are off. */
export function crop(bitmap: Bitmap, box: Box): Bitmap {
  const mask = rowMask(box.height);
  const columns = new Uint16Array(Math.max(0, box.width));
  for (let x = 0; x < columns.length; x++) {
    const column = bitmap.columns[box.x + x] ?? 0;
    columns[x] = (box.y >= 0 ? column >> box.y : column << -box.y) & mask;
  }
  return { height: box.height, columns };
}

/** Removes empty columns at both sides. */
export function trimSides(bitmap: Bitmap): Bitmap {
  const box = inkBox(bitmap);
  if (!box) return blank(0, bitmap.height);
  return crop(bitmap, { ...box, y: 0, height: bitmap.height });
}

export function trim(bitmap: Bitmap): Bitmap {
  const box = inkBox(bitmap);
  return box ? crop(bitmap, box) : blank(0, 0);
}

export function resize(bitmap: Bitmap, width: number): Bitmap {
  return crop(bitmap, { x: 0, y: 0, width, height: bitmap.height });
}

/** Centers vertically and cuts what does not fit. */
export function toBadgeHeight(bitmap: Bitmap): Bitmap {
  if (bitmap.height === ROWS) return bitmap;
  const y = -Math.floor((ROWS - bitmap.height) / 2);
  return crop(bitmap, { x: 0, y, width: widthOf(bitmap), height: ROWS });
}

export function concat(parts: readonly Bitmap[], height = ROWS): Bitmap {
  const result = blank(
    parts.reduce((sum, part) => sum + widthOf(part), 0),
    height,
  );
  let x = 0;
  for (const part of parts) {
    result.columns.set(part.columns, x);
    x += widthOf(part);
  }
  return result;
}

export function combine(
  target: Bitmap,
  source: Bitmap,
  x: number,
  y: number,
  mode: Combine = "add",
): Bitmap {
  const result = clone(target);
  const all = rowMask(target.height);
  const covered = y >= 0 ? rowMask(source.height) << y : rowMask(source.height) >> -y;
  source.columns.forEach((column, i) => {
    const at = x + i;
    if (at < 0 || at >= result.columns.length) return;
    const ink = (y >= 0 ? column << y : column >> -y) & all;
    const old = result.columns[at]!;
    if (mode === "add") result.columns[at] = old | ink;
    else if (mode === "erase") result.columns[at] = old & ~ink;
    else if (mode === "toggle") result.columns[at] = old ^ ink;
    else result.columns[at] = (old & ~covered) | ink;
  });
  return result;
}

export function clearBox(bitmap: Bitmap, box: Box): Bitmap {
  return combine(bitmap, blank(box.width, box.height), box.x, box.y, "replace");
}

export function invert({ columns, height }: Bitmap): Bitmap {
  const mask = rowMask(height);
  return { height, columns: columns.map((column) => ~column & mask) };
}

export function mirror({ columns, height }: Bitmap): Bitmap {
  return { height, columns: columns.toReversed() };
}

export function flip({ columns, height }: Bitmap): Bitmap {
  return {
    height,
    columns: columns.map((column) => {
      let turned = 0;
      for (let y = 0; y < height; y++) if ((column >> y) & 1) turned |= 1 << (height - 1 - y);
      return turned;
    }),
  };
}

/** Turns clockwise by 90 degrees. The width becomes the height and may be 16 at most. */
export function rotate(bitmap: Bitmap): Bitmap {
  const { height } = bitmap;
  const width = widthOf(bitmap);
  const result = blank(height, width);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (getPixel(bitmap, x, y)) plot(result, height - 1 - y, x, true);
  return result;
}

/** Moves the picture, what leaves on one side comes back on the other. */
export function shift({ columns, height }: Bitmap, dx: number, dy: number): Bitmap {
  const width = columns.length;
  const mask = rowMask(height);
  const down = ((dy % height) + height) % height;
  return {
    height,
    columns: columns.map((_, x) => {
      const column = columns[(((x - dx) % width) + width) % width]!;
      return ((column << down) | (column >> (height - down))) & mask;
    }),
  };
}

export function insertColumns(bitmap: Bitmap, at: number, count: number): Bitmap {
  const { columns, height } = bitmap;
  return concat(
    [
      { height, columns: columns.slice(0, at) },
      blank(count, height),
      { height, columns: columns.slice(at) },
    ],
    height,
  );
}

export function removeColumns({ columns, height }: Bitmap, at: number, count: number): Bitmap {
  return {
    height,
    columns: Uint16Array.from([...columns.slice(0, at), ...columns.slice(at + count)]),
  };
}

/** Centers the ink horizontally. */
export function centered(bitmap: Bitmap, width = COLS): Bitmap {
  const ink = trimSides(bitmap);
  const x = Math.floor((width - widthOf(ink)) / 2);
  return combine(blank(width, bitmap.height), ink, x, 0);
}

/** Cuts into pieces of the same width, the last one is filled up. */
export function slice(bitmap: Bitmap, width = COLS): Bitmap[] {
  const count = Math.max(1, Math.ceil(widthOf(bitmap) / width));
  return Array.from({ length: count }, (_, i) =>
    crop(bitmap, { x: i * width, y: 0, width, height: bitmap.height }),
  );
}

/** Three hex digits per column. */
export function toHex({ columns }: Bitmap): string {
  return Array.from(columns, (column) => column.toString(16).padStart(3, "0")).join("");
}

export function fromHex(hex: string, height = ROWS): Bitmap {
  if (!/^([0-9a-f]{3})*$/i.test(hex)) throw new Error("Not a bitmap");
  const mask = rowMask(height);
  return fromColumns(
    (hex.match(/.{3}/g) ?? []).map((part) => Number.parseInt(part, 16) & mask),
    height,
  );
}
