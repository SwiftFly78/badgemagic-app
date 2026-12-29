import type { TransferOptions } from "./bluetooth";
import { BadgeError } from "./errors";
import { sleep, within } from "./wait";

const BOOTLOADERS = [
  { vendorId: 0x4348, productId: 0x55e0 },
  { vendorId: 0x1a86, productId: 0x55e0 },
  { vendorId: 0x1a86, productId: 0xfe10 },
];
const ENDPOINT = 2;
const REPLY_BYTES = 64;
const CHIP = 0x82;
const CHIP_FAMILY = 0x16;
const SECTOR_BYTES = 1024;
const CHUNK_BYTES = 56;

const IDENTIFY = 0xa1;
const END = 0xa2;
const KEY = 0xa3;
const ERASE = 0xa4;
const PROGRAM = 0xa5;
const VERIFY = 0xa6;
const CONFIG = 0xa7;

/** Some bootloaders answer a read with the second one. */
const OK = [0, 0x82];

const isBootloader = (device: USBDevice) =>
  BOOTLOADERS.some(
    ({ vendorId, productId }) => device.vendorId === vendorId && device.productId === productId,
  );

/** A badge in update mode the user picked before. */
export async function knownBootloader(): Promise<USBDevice | undefined> {
  return (await navigator.usb?.getDevices())?.find(isBootloader);
}

/** Finds a badge in update mode. Has to be called from a click. */
export async function chooseBootloader(): Promise<USBDevice> {
  if (!navigator.usb) throw new BadgeError("unsupported");
  const known = await knownBootloader();
  if (known) return known;
  try {
    return await navigator.usb.requestDevice({ filters: BOOTLOADERS });
  } catch (error) {
    throw new BadgeError("cancelled", error);
  }
}

const sum = (bytes: Uint8Array) => bytes.reduce((total, byte) => (total + byte) & 0xff, 0);

function framed(command: number, payload: ArrayLike<number>): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(3 + payload.length);
  bytes.set([command, payload.length & 0xff, payload.length >> 8]);
  bytes.set(payload, 3);
  return bytes;
}

async function ask(
  device: USBDevice,
  command: number,
  payload: ArrayLike<number>,
  patience = 1000,
): Promise<Uint8Array> {
  await within(device.transferOut(ENDPOINT, framed(command, payload)), patience, "flash-failed");
  const { data } = await within(device.transferIn(ENDPOINT, REPLY_BYTES), patience, "flash-failed");
  const reply = data
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : new Uint8Array();
  if (reply[0] !== command || !OK.includes(reply[1]!)) throw new BadgeError("flash-failed");
  return reply.subarray(4);
}

/** Replaces the firmware. The bootloader itself is never touched, so this can always be repeated. */
export async function flash(
  device: USBDevice,
  image: Uint8Array,
  { signal, onProgress }: TransferOptions = {},
): Promise<void> {
  try {
    await device.open();
    if (!device.configuration) await device.selectConfiguration(1);
    await device.claimInterface(0);
  } catch (error) {
    await device.close().catch(() => {});
    throw new BadgeError("no-access", error);
  }
  try {
    const chip = await ask(device, IDENTIFY, [
      0,
      0,
      ...new TextEncoder().encode("MCU ISP & WCH.CN"),
    ]);
    if (chip[0] !== CHIP || chip[1] !== CHIP_FAMILY) throw new BadgeError("wrong-chip");
    await sleep(30, signal);
    const id = (await ask(device, CONFIG, [0x1f, 0])).subarray(18, 26);
    const key = new Uint8Array(8).fill(sum(id));
    key[7]! += CHIP;
    await sleep(30, signal);

    const padded = new Uint8Array(Math.ceil(image.length / SECTOR_BYTES) * SECTOR_BYTES);
    padded.set(image);
    const sectors = Math.max(8, padded.length / SECTOR_BYTES + 1);
    // From here on the badge needs the whole new firmware, so it cannot be cancelled anymore.
    await ask(device, ERASE, [sectors & 0xff, sectors >> 8, 0, 0], 6000);
    await sleep(500);

    const send = async (command: number, address: number, chunk: Uint8Array) => {
      const payload = new Uint8Array(5 + chunk.length);
      new DataView(payload.buffer).setUint32(0, address, true);
      chunk.forEach((byte, i) => {
        payload[5 + i] = byte ^ key[i % 8]!;
      });
      const [status] = await ask(device, command, payload);
      if (status !== 0) throw new BadgeError("flash-failed");
    };
    const steps = [
      { command: PROGRAM, from: 0 },
      { command: VERIFY, from: 0.5 },
    ];
    for (const { command, from } of steps) {
      const [check] = await ask(device, KEY, new Uint8Array(30));
      if (check !== sum(key)) throw new BadgeError("flash-failed");
      for (let address = 0; address < padded.length; address += CHUNK_BYTES) {
        await send(command, address, padded.subarray(address, address + CHUNK_BYTES));
        onProgress?.(from + (0.5 * address) / padded.length);
      }
      if (command === PROGRAM) await send(PROGRAM, padded.length, new Uint8Array());
    }
    await sleep(50);
    // The badge may restart before it answers.
    await ask(device, END, [1]).catch(() => {});
    onProgress?.(1);
  } catch (error) {
    if (error instanceof BadgeError || signal?.aborted) throw error;
    throw new BadgeError("flash-failed", error);
  } finally {
    await device.close().catch(() => {});
  }
}
