import type { Slot } from "./bluetooth";
import { BadgeError } from "./errors";

export type Connector = "usb-c" | "micro-b";
export type ImageKind = "full" | Slot;

export interface FirmwareImage {
  bytes: Uint8Array<ArrayBuffer>;
  /** "full" is for USB, the others are for one of the two slots of wireless updates. */
  kind: ImageKind;
  connector: Connector;
  version: string;
}

const SOURCE = "https://raw.githubusercontent.com/fossasia/badgemagic-firmware/bin";
const SLOT_BYTES = 216 * 1024;
const SLOT_A = 0x1000;
const SLOT_B = SLOT_A + SLOT_BYTES;
const FLASH_BYTES = 448 * 1024;

function utf16(text: string): Uint8Array {
  return Uint8Array.from({ length: text.length * 2 }, (_, i) =>
    i % 2 ? 0 : text.charCodeAt(i / 2),
  );
}

function contains(bytes: Uint8Array, part: Uint8Array): boolean {
  for (let at = bytes.indexOf(part[0]!); at >= 0; at = bytes.indexOf(part[0]!, at + 1))
    if (part.every((byte, i) => bytes[at + i] === byte)) return true;
  return false;
}

/** Makes sure that a file really is a firmware for these badges. */
export function inspectFirmware(bytes: Uint8Array<ArrayBuffer>): FirmwareImage {
  const reject = () => new BadgeError("wrong-file");
  if (bytes.length < 32 * 1024 || bytes.length > FLASH_BYTES) throw reject();
  if (!contains(bytes, utf16("LED Badge Magic"))) throw reject();
  const usbC = contains(bytes, utf16("BM1144-C fw: v"));
  if (!usbC && !contains(bytes, utf16("BM1144 fw: v"))) throw reject();
  const start = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true);
  let kind: ImageKind;
  if (start === 0) kind = "full";
  else if (start >= SLOT_A && start < SLOT_B) kind = "A";
  else if (start >= SLOT_B && start < SLOT_B + SLOT_BYTES) kind = "B";
  else throw reject();
  if (kind !== "full" && bytes.length > SLOT_BYTES) throw reject();
  const text = new TextDecoder("latin1").decode(bytes);
  const version = /v\d+\.\d+(?:\.\d+)?(?:-\d+-g[0-9a-f]{7,})?/.exec(text)?.[0] ?? "";
  return { bytes, kind, connector: usbC ? "usb-c" : "micro-b", version };
}

export async function downloadFirmware(
  connector: Connector,
  keys: 2 | 4,
  kind: ImageKind,
  signal?: AbortSignal,
): Promise<FirmwareImage> {
  const folder = `${SOURCE}/${connector}-${keys}key`;
  const file =
    kind === "full" ? "badgemagic-ch582.bin" : `slot${kind}/badgemagic-ch582-slot${kind}.bin`;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    const response = await fetch(`${folder}/${file}`, { signal, cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    signal?.throwIfAborted();
    throw new BadgeError("download-failed", error);
  }
  const image = inspectFirmware(bytes);
  if (image.kind !== kind || image.connector !== connector) throw new BadgeError("wrong-file");
  return image;
}
