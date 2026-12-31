import { type Bitmap, fromRows, toRows, widthOf } from "~/core/bitmap";
import { type Package, readPackage } from "~/core/exchange";
import { toPng } from "./pictures";

/** What was found in the clipboard or dropped on the page. */
export type Clip =
  | { kind: "picture"; picture: Bitmap }
  | { kind: "package"; content: Package }
  | { kind: "image"; file: Blob }
  | { kind: "text"; text: string };

/** Used when the browser does not let us read the clipboard. */
let last: Clip | undefined;

/** Reads rows of "#" and ".", so pictures can also travel through a chat. */
export function fromPattern(text: string): Bitmap | null {
  const rows = text.trim().split(/\r?\n/);
  const width = rows[0]!.length;
  if (rows.length > 16 || rows.some((row) => row.length !== width || !/^[#.]+$/.test(row)))
    return null;
  return fromRows(rows);
}

function fromText(text: string): Clip | null {
  const picture = fromPattern(text);
  if (picture) return { kind: "picture", picture };
  if (text.trimStart().startsWith("{"))
    try {
      return { kind: "package", content: readPackage(JSON.parse(text)) };
    } catch {
      // Not one of ours.
    }
  return text ? { kind: "text", text } : null;
}

export const toPattern = (picture: Bitmap) => toRows(picture).join("\n");

export async function copyPicture(picture: Bitmap): Promise<void> {
  if (!widthOf(picture)) return;
  last = { kind: "picture", picture };
  const text = toPattern(picture);
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/plain": new Blob([text], { type: "text/plain" }),
        "image/png": toPng(picture),
      }),
    ]);
  } catch {
    await navigator.clipboard?.writeText(text).catch(() => {});
  }
}

export async function copyPackage(json: object): Promise<void> {
  last = { kind: "package", content: readPackage(json) };
  await navigator.clipboard?.writeText(JSON.stringify(json)).catch(() => {});
}

/** For paste and drop events, needs no permission. */
export function readTransfer(data: DataTransfer | null): Clip | null {
  if (!data) return null;
  const clip = fromText(data.getData("text/plain"));
  if (clip && clip.kind !== "text") return clip;
  const file = [...data.files].find(({ type }) => type.startsWith("image/"));
  return file ? { kind: "image", file } : clip;
}

/** For paste buttons, the browser may ask for permission. */
export async function readClipboard(): Promise<Clip | null> {
  try {
    const items = await navigator.clipboard.read();
    for (const type of ["text/plain", "image/png"]) {
      const item = items.find(({ types }) => types.includes(type));
      if (!item) continue;
      const blob = await item.getType(type);
      const clip: Clip | null =
        type === "text/plain" ? fromText(await blob.text()) : { kind: "image", file: blob };
      if (clip) return clip;
    }
    return null;
  } catch {
    return last ?? null;
  }
}
