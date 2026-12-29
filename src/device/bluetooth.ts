import { COLS } from "~/core/bitmap";
import { toPackets } from "~/core/encode";
import { BadgeError } from "./errors";
import type { Connector } from "./firmware";
import { sleep, within } from "./wait";

const UPLOAD = 0xfee0;
const PACKETS = 0xfee1;
const SLOT = 0xfee2;
const CONTROL = 0xf055;
const REPLY = 0xf056;
const COMMAND = 0xf057;
const BATTERY = 0x180f;
const BATTERY_LEVEL = 0x2a19;
const ABOUT = 0x180a;
const MODEL = 0x2a24;
const VERSION = 0x2a26;

const NAMES = ["LSLED", "VBLAB", "LED Badge Magic"];
const PACKET_BYTES = 16;
const BLOCK_BYTES = 4096;
const PAGE_BYTES = 256;
const CHUNK_BYTES = 48;

const CONNECT_MS = 60_000;
const ATTEMPT_MS = 15_000;
const ANSWER_MS = 5000;
/** The original firmware loses packets that follow too quickly. */
const PACKET_PAUSE_MS = 120;
const SETTLE_MS = 300;

export type Slot = "A" | "B";

export interface BadgeDetails {
  name: string;
  /** Runs the open firmware. */
  open: boolean;
  version?: string;
  connector?: Connector;
  battery?: number;
  /** Can be updated over Bluetooth. */
  updatable: boolean;
}

export interface TransferOptions {
  signal?: AbortSignal;
  /** Called with a number from 0 to 1. */
  onProgress?: (done: number) => void;
}

export interface UploadOptions extends TransferOptions {
  /** Asks for the digits on the badge. `again` is set when the last answer was wrong. */
  askPin?: (again: boolean, signal: AbortSignal) => Promise<string>;
}

interface Ports {
  packets: BluetoothRemoteGATTCharacteristic;
  updates?: BluetoothRemoteGATTCharacteristic;
  slot?: BluetoothRemoteGATTCharacteristic;
  command?: BluetoothRemoteGATTCharacteristic;
  reply?: BluetoothRemoteGATTCharacteristic;
}

const has = (characteristic: BluetoothRemoteGATTCharacteristic, short: number) =>
  characteristic.uuid.startsWith(`0000${short.toString(16)}-`);

async function find(service: BluetoothRemoteGATTService | undefined, short: number) {
  return service?.getCharacteristic(short).catch(() => undefined);
}

async function read(characteristic: BluetoothRemoteGATTCharacteristic | undefined) {
  return characteristic?.readValue().catch(() => undefined);
}

async function write(target: BluetoothRemoteGATTCharacteristic, bytes: Uint8Array<ArrayBuffer>) {
  const work = target.writeValueWithResponse
    ? target.writeValueWithResponse(bytes)
    : target.writeValue(bytes);
  await within(work, ANSWER_MS, "interrupted");
}

/** Lets the user pick a badge. Has to be called from a click. */
export async function chooseBadge(): Promise<BluetoothDevice> {
  const { bluetooth } = navigator;
  if (!bluetooth) throw new BadgeError("unsupported");
  try {
    return await bluetooth.requestDevice({
      filters: [{ services: [UPLOAD] }, ...NAMES.map((namePrefix) => ({ namePrefix }))],
      optionalServices: [UPLOAD, CONTROL, BATTERY, ABOUT],
    });
  } catch (error) {
    const available = await bluetooth.getAvailability?.().catch(() => true);
    throw new BadgeError(available === false ? "bluetooth-off" : "cancelled", error);
  }
}

/** Badges the user picked before, only a few browsers can tell. */
export async function knownBadges(): Promise<BluetoothDevice[]> {
  return (await navigator.bluetooth?.getDevices?.().catch(() => [])) ?? [];
}

async function findPorts(gatt: BluetoothRemoteGATTServer): Promise<Ports> {
  let packets: BluetoothRemoteGATTCharacteristic | undefined;
  let updates: BluetoothRemoteGATTCharacteristic | undefined;
  let slot: BluetoothRemoteGATTCharacteristic | undefined;
  // Badges with wireless updates have a second service with the same id. A picture sent there could erase the firmware.
  for (const service of await gatt.getPrimaryServices(UPLOAD)) {
    const found = await service.getCharacteristics();
    const channel = found.find((characteristic) => has(characteristic, PACKETS));
    const slotInfo = found.find((characteristic) => has(characteristic, SLOT));
    if (slotInfo) {
      slot = slotInfo;
      updates = channel;
    } else packets = channel ?? packets;
  }
  if (!packets) throw new BadgeError("unreachable");
  const control = await gatt.getPrimaryService(CONTROL).catch(() => undefined);
  return {
    packets,
    updates,
    slot,
    command: await find(control, COMMAND),
    reply: await find(control, REPLY),
  };
}

async function findDetails(
  device: BluetoothDevice,
  gatt: BluetoothRemoteGATTServer,
  ports: Ports,
): Promise<BadgeDetails> {
  const details: BadgeDetails = {
    name: device.name ?? "",
    open: !!ports.command,
    updatable: !!ports.updates,
  };
  if (!details.open) return details;
  const about = await gatt.getPrimaryService(ABOUT).catch(() => undefined);
  const battery = await gatt.getPrimaryService(BATTERY).catch(() => undefined);
  const text = (value?: DataView) => (value ? new TextDecoder().decode(value) : "");
  const model = text(await read(await find(about, MODEL)));
  if (model.startsWith("BM1144"))
    details.connector = model.startsWith("BM1144-C") ? "usb-c" : "micro-b";
  details.version = /v\d+\.\d+[\w.-]*/.exec(text(await read(await find(about, VERSION))))?.[0];
  const level = await read(await find(battery, BATTERY_LEVEL));
  if (level?.byteLength) details.battery = Math.min(100, level.getUint8(0));
  return details;
}

/** An open connection to a badge. */
export class BadgeLink {
  readonly device: BluetoothDevice;
  readonly details: BadgeDetails;
  /** Aborts when the connection is gone. */
  readonly lost: AbortSignal;
  readonly #ports: Ports;
  #listening = false;

  private constructor(
    device: BluetoothDevice,
    details: BadgeDetails,
    ports: Ports,
    lost: AbortSignal,
  ) {
    this.device = device;
    this.details = details;
    this.#ports = ports;
    this.lost = lost;
  }

  /** Keeps trying for a while, so the badge can be switched on in the meantime. */
  static async open(device: BluetoothDevice, signal?: AbortSignal): Promise<BadgeLink> {
    const gatt = device.gatt;
    if (!gatt) throw new BadgeError("unreachable");
    const deadline = Date.now() + CONNECT_MS;
    for (;;) {
      signal?.throwIfAborted();
      const lost = new AbortController();
      const onLost = () => lost.abort(new BadgeError("interrupted"));
      device.addEventListener("gattserverdisconnected", onLost, { once: true });
      try {
        await within(gatt.connect(), ATTEMPT_MS, "unreachable", signal);
        const stop = signal ? AbortSignal.any([signal, lost.signal]) : lost.signal;
        const discover = async () => {
          const ports = await findPorts(gatt);
          return new BadgeLink(device, await findDetails(device, gatt, ports), ports, lost.signal);
        };
        const link = await within(discover(), ATTEMPT_MS, "unreachable", stop);
        stop.throwIfAborted();
        return link;
      } catch (error) {
        device.removeEventListener("gattserverdisconnected", onLost);
        gatt.disconnect();
        signal?.throwIfAborted();
        if (Date.now() > deadline) throw new BadgeError("unreachable", error);
        await sleep(500, signal);
      }
    }
  }

  get connected(): boolean {
    return !!this.device.gatt?.connected;
  }

  close(): void {
    this.device.gatt?.disconnect();
  }

  /** Stores the messages on the badge. The badge disconnects afterwards. */
  async upload(bytes: Uint8Array, options: UploadOptions = {}): Promise<void> {
    const { signal, onProgress, askPin } = options;
    const { open } = this.details;
    const packets = toPackets(bytes, PACKET_BYTES);
    const last = packets.length - 1;
    // The apps for the original firmware always send some zeros at the end.
    if (!open && bytes.length % PACKET_BYTES === 0) packets.push(new Uint8Array(PACKET_BYTES));
    if (!open) await sleep(SETTLE_MS, signal);
    for (let i = 0; i < packets.length; i++) {
      signal?.throwIfAborted();
      try {
        await write(this.#ports.packets, packets[i]!);
      } catch (error) {
        // The badge restarts as soon as it has everything.
        if (i >= last) break;
        if (i > 0 || !open || !this.connected)
          throw new BadgeError(this.connected ? "rejected" : "interrupted", error);
        await this.#unlock(askPin, signal);
        i--;
        continue;
      }
      onProgress?.((i + 1) / packets.length);
      if (!open) await sleep(PACKET_PAUSE_MS, signal);
    }
    onProgress?.(1);
    if (!open) await sleep(SETTLE_MS, signal);
  }

  async #unlock(askPin: UploadOptions["askPin"], signal?: AbortSignal): Promise<void> {
    if (!askPin) throw new BadgeError("rejected");
    const stop = signal ? AbortSignal.any([signal, this.lost]) : this.lost;
    for (let again = false; ; again = true) {
      const pin = await askPin(again, stop);
      stop.throwIfAborted();
      const packet = new Uint8Array(PACKET_BYTES);
      packet.set(new TextEncoder().encode(pin).subarray(0, 4));
      try {
        return await write(this.#ports.packets, packet);
      } catch (error) {
        if (!this.connected) throw new BadgeError("interrupted", error);
      }
    }
  }

  async #run(...bytes: number[]): Promise<void> {
    const { command, reply } = this.#ports;
    if (!command) throw new BadgeError("unsupported");
    if (reply && !this.#listening) {
      await reply.startNotifications().catch(() => {});
      this.#listening = true;
    }
    let status = 0;
    const onReply = () => {
      status = reply?.value?.byteLength ? reply.value.getUint8(0) : 0;
    };
    reply?.addEventListener("characteristicvaluechanged", onReply);
    try {
      await write(command, new Uint8Array(bytes));
      await sleep(100);
    } catch (error) {
      throw new BadgeError(this.connected ? "rejected" : "interrupted", error);
    } finally {
      reply?.removeEventListener("characteristicvaluechanged", onReply);
    }
    if (status) throw new BadgeError("rejected");
  }

  /** For commands that end the connection. */
  async #runLast(...bytes: number[]): Promise<void> {
    await this.#run(...bytes).catch((error) => {
      if (this.connected) throw error;
    });
  }

  powerOff(): Promise<void> {
    return this.#runLast(1, 0);
  }

  restart(): Promise<void> {
    return this.#runLast(1, 2);
  }

  /** From 0 to 3. */
  async setBrightness(level: number): Promise<void> {
    await this.#run(8, 1, level);
    await this.#run(6);
  }

  async setAlwaysReachable(on: boolean): Promise<void> {
    await this.#run(4, 0, on ? 1 : 0);
    await this.#run(6);
  }

  async rename(name: string): Promise<void> {
    await this.#run(4, 1, ...new TextEncoder().encode(name).subarray(0, 20));
    await this.#run(6);
  }

  async resetSettings(): Promise<void> {
    await this.#run(7);
    await this.#run(6);
  }

  startMirror(): Promise<void> {
    return this.#run(2, 0);
  }

  stopMirror(): Promise<void> {
    return this.#run(2, 1);
  }

  /** Shows a picture right away without storing it, only after `startMirror`. */
  async mirror(columns: Uint16Array): Promise<void> {
    const { command } = this.#ports;
    if (!command) throw new BadgeError("unsupported");
    const bytes = new Uint8Array(1 + 2 * COLS);
    const view = new DataView(bytes.buffer);
    bytes[0] = 3;
    for (let x = 0; x < COLS; x++) view.setUint16(1 + 2 * x, columns[x] ?? 0, true);
    try {
      await write(command, bytes);
    } catch (error) {
      throw new BadgeError(this.connected ? "rejected" : "interrupted", error);
    }
  }

  async runningSlot(): Promise<Slot> {
    const { slot, updates } = this.#ports;
    if (!updates) throw new BadgeError("unsupported");
    let number = (await read(slot))?.getUint8(0);
    if (number !== 1 && number !== 2) {
      await write(updates, new Uint8Array([0x84, 0]));
      number = await this.#updateStatus(updates, 1000);
    }
    if (number !== 1 && number !== 2) throw new BadgeError("rejected");
    return number === 1 ? "A" : "B";
  }

  /** The answer to the last update command, 0 means success. */
  async #updateStatus(
    channel: BluetoothRemoteGATTCharacteristic,
    patience: number,
  ): Promise<number | undefined> {
    const deadline = Date.now() + patience;
    for (;;) {
      const reply = await within(channel.readValue(), ANSWER_MS, "interrupted");
      if (reply.byteLength) return reply.getUint8(0);
      if (Date.now() > deadline) return undefined;
      await sleep(100);
    }
  }

  /** Writes a firmware into the slot that is not running and starts it. */
  async update(image: Uint8Array, target: Slot, options: TransferOptions = {}): Promise<void> {
    const { signal, onProgress } = options;
    const { updates } = this.#ports;
    if (!updates) throw new BadgeError("unsupported");
    if ((await this.runningSlot()) === target) throw new BadgeError("wrong-file");
    try {
      const blocks = Math.ceil(image.length / BLOCK_BYTES);
      const erase = new Uint8Array(20);
      erase.set([0x81, 4, 0, 0, blocks & 0xff, blocks >> 8]);
      await write(updates, erase);
      if ((await this.#updateStatus(updates, 10_000)) !== 0) throw new BadgeError("flash-failed");
      const padded = new Uint8Array(Math.ceil(image.length / 16) * 16).fill(0xff);
      padded.set(image);
      for (let offset = 0; offset < padded.length; ) {
        signal?.throwIfAborted();
        const room = PAGE_BYTES - (offset % PAGE_BYTES);
        const chunk = padded.subarray(offset, offset + Math.min(CHUNK_BYTES, room));
        const address = offset / 16;
        const packet = new Uint8Array(4 + chunk.length);
        packet.set([0x80, chunk.length, address & 0xff, address >> 8]);
        packet.set(chunk, 4);
        await write(updates, packet);
        offset += chunk.length;
        const checks = offset % BLOCK_BYTES === 0 || offset === padded.length;
        if (checks && (await this.#updateStatus(updates, 1000)) !== 0)
          throw new BadgeError("flash-failed");
        onProgress?.(offset / padded.length);
      }
      await sleep(SETTLE_MS, signal);
    } catch (error) {
      if (error instanceof BadgeError || signal?.aborted) throw error;
      throw new BadgeError(this.connected ? "flash-failed" : "interrupted", error);
    }
    let status: number | undefined;
    try {
      await write(updates, new Uint8Array([0x83, 2, target === "A" ? 1 : 2, 0]));
      status = await this.#updateStatus(updates, 500);
    } catch {
      // The badge restarts with the new firmware.
    }
    if (status) throw new BadgeError("flash-failed");
  }
}
