import { type Bitmap, toBadgeHeight, trimSides } from "~/core/bitmap";
import { readGif } from "~/core/gif";
import type { Pixels } from "~/core/image";

const MAX_SIDE = 1200;

export interface Picture {
  frames: Pixels[];
  /** Milliseconds per frame, 0 for still pictures. */
  duration: number;
}

export class PictureError extends Error {
  override readonly name = "PictureError";
}

async function readStill(file: Blob): Promise<Pixels> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const natural = { width: image.naturalWidth || 300, height: image.naturalHeight || 150 };
    const factor = Math.min(1, MAX_SIDE / Math.max(natural.width, natural.height));
    const width = Math.max(1, Math.round(natural.width * factor));
    const height = Math.max(1, Math.round(natural.height * factor));
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function readPicture(file: Blob): Promise<Picture> {
  try {
    if (file.type === "image/gif") {
      const frames = readGif(new Uint8Array(await file.arrayBuffer()));
      if (frames.length > 1) {
        const total = frames.reduce((sum, { duration }) => sum + duration, 0);
        return { frames, duration: total / frames.length };
      }
    }
    return { frames: [await readStill(file)], duration: 0 };
  } catch (error) {
    throw new PictureError("Not a picture", { cause: error });
  }
}

const urls = new WeakMap<Bitmap, string>();

/** A sharp picture with one round dot per lit pixel, black on transparent. */
export function pictureUrl(bitmap: Bitmap): string {
  let url = urls.get(bitmap);
  if (url) return url;
  let path = "";
  bitmap.columns.forEach((column, x) => {
    for (let y = 0; y < bitmap.height; y++)
      if ((column >> y) & 1) path += `M${x}.08 ${y}.5a.42.42 0 1 0 .84 0a.42.42 0 1 0-.84 0`;
  });
  const { height } = bitmap;
  const width = Math.max(1, bitmap.columns.length);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width * 4}" height="${height * 4}"><path d="${path}"/></svg>`;
  url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  urls.set(bitmap, url);
  return url;
}

/** For other apps: glowing pixels on black. */
export function toPng(bitmap: Bitmap, color = "#fff", size = 12): Promise<Blob> {
  const canvas = Object.assign(document.createElement("canvas"), {
    width: bitmap.columns.length * size,
    height: bitmap.height * size,
  });
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#000";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = color;
  bitmap.columns.forEach((column, x) => {
    for (let y = 0; y < bitmap.height; y++)
      if ((column >> y) & 1) context.fillRect(x * size, y * size, size, size);
  });
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new PictureError("Empty"))),
      "image/png",
    );
  });
}

export const forBadge = (bitmap: Bitmap): Bitmap => trimSides(toBadgeHeight(bitmap));
