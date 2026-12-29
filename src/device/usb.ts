import { toPackets } from "~/core/encode";
import type { TransferOptions } from "./bluetooth";
import { BadgeError } from "./errors";
import { sleep, within } from "./wait";

const BADGE = { vendorId: 0x0416, productId: 0x5020 };
const REPORT_BYTES = 64;
const REPORT_PAUSE_MS = 50;

const isBadge = (device: HIDDevice) =>
  device.vendorId === BADGE.vendorId && device.productId === BADGE.productId;

/** A badge on the cable the user picked before. */
export async function knownUsbBadge(): Promise<HIDDevice | undefined> {
  return (await navigator.hid?.getDevices().catch(() => []))?.find(isBadge);
}

/** Finds the badge on the cable. Has to be called from a click. */
export async function chooseUsbBadge(): Promise<HIDDevice> {
  const { hid } = navigator;
  if (!hid) throw new BadgeError("unsupported");
  const known = await knownUsbBadge();
  if (known) return known;
  const [chosen] = await hid.requestDevice({ filters: [BADGE] });
  if (!chosen) throw new BadgeError("cancelled");
  return chosen;
}

export function hasOpenFirmware(device: HIDDevice): boolean {
  return device.productName.includes("LED Badge Magic");
}

export async function sendByUsb(
  device: HIDDevice,
  bytes: Uint8Array,
  { signal, onProgress }: TransferOptions = {},
): Promise<void> {
  try {
    if (!device.opened) await device.open();
  } catch (error) {
    throw new BadgeError("no-access", error);
  }
  try {
    const reports = toPackets(bytes, REPORT_BYTES);
    for (const [i, report] of reports.entries()) {
      signal?.throwIfAborted();
      try {
        await within(device.sendReport(0, report), 5000, "interrupted");
      } catch (error) {
        // The badge restarts as soon as it has everything.
        if (i < reports.length - 1) throw new BadgeError("interrupted", error);
      }
      onProgress?.((i + 1) / reports.length);
      await sleep(REPORT_PAUSE_MS, signal);
    }
  } finally {
    await device.close().catch(() => {});
  }
}
