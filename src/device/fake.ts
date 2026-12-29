export interface FakeOptions {
  /** "slots" is an open firmware with wireless updates. */
  firmware?: "original" | "open" | "slots";
  name?: string;
  version?: string;
  model?: string;
  battery?: number;
  pin?: string;
  runningSlot?: 1 | 2;
  /** Connection attempts that fail before the badge answers. */
  sleepy?: number;
  /** Number of the upload packet after which the connection breaks, once. */
  breaksAfter?: number;
  /** Milliseconds each operation takes. */
  delay?: number;
  chip?: [number, number];
  usbName?: string;
}

export interface FakeState {
  /** Every complete upload. */
  uploads: Uint8Array[];
  commands: number[][];
  /** Commands that reached the update channel. */
  updateCommands: number[][];
  slots: { A: Uint8Array; B: Uint8Array };
  startedSlot?: "A" | "B";
  /** Program memory written over USB. */
  flash: Uint8Array;
  restarted: boolean;
  connects: number;
  mirrored: number[][];
}

/**
 * A badge for tests that follows the behavior of the real firmware.
 * Playwright runs this function inside of the page, so it must not use anything from outside.
 */
export function installFakeBadge(options: FakeOptions = {}): FakeState {
  const firmware = options.firmware ?? "original";
  const open = firmware !== "original";
  const runningSlot = options.runningSlot ?? 1;
  const delay = options.delay ?? 0;
  const SLOT_BYTES = 216 * 1024;
  let sleepy = options.sleepy ?? 0;
  let breaksAfter = options.breaksAfter;

  const state: FakeState = {
    uploads: [],
    commands: [],
    updateCommands: [],
    slots: { A: new Uint8Array(SLOT_BYTES).fill(1), B: new Uint8Array(SLOT_BYTES).fill(1) },
    flash: new Uint8Array(448 * 1024).fill(1),
    restarted: false,
    connects: 0,
    mirrored: [],
  };

  const uuid = (short: number) => `0000${short.toString(16)}-0000-1000-8000-00805f9b34fb`;
  const pause = () => new Promise<void>((resolve) => setTimeout(resolve, delay));
  const failure = (name: string, message: string) => new DOMException(message, name);
  const totalOf = (bytes: number[]) => {
    let segments = 0;
    for (let i = 16; i < 32; i += 2) segments += (bytes[i]! << 8) | bytes[i + 1]!;
    return 64 + segments * 11;
  };
  const isHeader = (bytes: number[]) =>
    [0x77, 0x61, 0x6e, 0x67, 0].every((byte, i) => bytes[i] === byte);

  class Characteristic extends EventTarget {
    readonly uuid: string;
    value: DataView | undefined;
    readonly #write: ((bytes: number[]) => void) | undefined;
    readonly #read: (() => number[]) | undefined;

    constructor(short: number, write?: (bytes: number[]) => void, read?: () => number[]) {
      super();
      this.uuid = uuid(short);
      this.#write = write;
      this.#read = read;
    }

    get properties() {
      return { write: !!this.#write, read: !!this.#read, notify: this.uuid === uuid(0xf056) };
    }

    async writeValueWithResponse(data: BufferSource) {
      await pause();
      if (!gatt.connected) throw failure("NetworkError", "GATT Server is disconnected.");
      const bytes = ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data);
      this.#write!([...bytes]);
      if (!gatt.connected) throw failure("NetworkError", "GATT Server is disconnected.");
    }

    async readValue() {
      await pause();
      if (!gatt.connected) throw failure("NetworkError", "GATT Server is disconnected.");
      if (!this.#read) throw failure("NotSupportedError", "GATT operation not permitted.");
      this.value = new DataView(new Uint8Array(this.#read()).buffer);
      return this.value;
    }

    async startNotifications() {
      return this;
    }

    notify(...bytes: number[]) {
      this.value = new DataView(new Uint8Array(bytes).buffer);
      this.dispatchEvent(new Event("characteristicvaluechanged"));
    }
  }

  const rejects = () => failure("NotSupportedError", "GATT operation failed for unknown reason.");
  let received: number[] = [];
  let authorized = false;

  const packets = new Characteristic(0xfee1, (bytes) => {
    if (bytes.length !== 16) throw rejects();
    if (open && options.pin && !authorized) {
      if (String.fromCharCode(...bytes.slice(0, 4)) !== options.pin) throw rejects();
      authorized = true;
      return;
    }
    if (isHeader(bytes)) received = [];
    else if (!received.length) {
      if (open) throw rejects();
      return;
    }
    received.push(...bytes);
    if (breaksAfter !== undefined && received.length / 16 >= breaksAfter) {
      breaksAfter = undefined;
      disconnect();
      return;
    }
    if (received.length > 48 && received.length >= totalOf(received)) {
      state.uploads.push(new Uint8Array(received.slice(0, totalOf(received))));
      received = [];
      if (open) disconnect();
    }
  });

  let answer: number[] = [];
  const target = runningSlot === 1 ? "B" : "A";
  const updates = new Characteristic(
    0xfee1,
    (bytes) => {
      state.updateCommands.push(bytes);
      const slot = state.slots[target];
      const address = (bytes[2]! | (bytes[3]! << 8)) * 16;
      if (bytes[0] === 0x81) {
        const blocks = bytes[4]! | (bytes[5]! << 8);
        slot.fill(0xff, address, address + blocks * 4096);
        answer = [];
        setTimeout(() => {
          answer = [0, 0];
        }, 50);
      } else if (bytes[0] === 0x80) {
        const erased = slot.subarray(address, address + bytes[1]!).every((byte) => byte === 0xff);
        if (erased) slot.set(bytes.slice(4, 4 + bytes[1]!), address);
        answer = [erased ? 0 : 1, 0];
      } else if (bytes[0] === 0x83) {
        state.startedSlot = target;
        disconnect();
      } else if (bytes[0] === 0x84) answer = [runningSlot, 0, 0, 0, 0, 0, 0, 0, 0];
    },
    () => {
      const reply = answer;
      answer = [];
      return reply;
    },
  );

  const replies = new Characteristic(0xf056, undefined, () => [0]);
  const commands = new Characteristic(0xf057, (bytes) => {
    if (bytes[0] === 3) state.mirrored.push(bytes.slice(1));
    else state.commands.push(bytes);
    if (bytes[0]! > 8) throw rejects();
    if (bytes[0] === 1 && (bytes[1] === 0 || bytes[1] === 2)) disconnect();
    else replies.notify(bytes[0] === 8 && bytes[2]! > 3 ? 0xfe : 0);
  });

  const service = (short: number, characteristics: Characteristic[]) => ({
    uuid: uuid(short),
    async getCharacteristics() {
      await pause();
      return characteristics;
    },
    async getCharacteristic(wanted: number) {
      await pause();
      const found = characteristics.find((characteristic) => characteristic.uuid === uuid(wanted));
      if (!found) throw failure("NotFoundError", "No Characteristics found.");
      return found;
    },
  });
  const text = (value: string) => () => [...new TextEncoder().encode(value)];

  const services = [
    ...(firmware === "slots"
      ? [service(0xfee0, [updates, new Characteristic(0xfee2, undefined, () => [runningSlot])])]
      : []),
    ...(open
      ? [
          service(0x180a, [
            new Characteristic(0x2a24, undefined, text(options.model ?? "BM1144-C")),
            new Characteristic(0x2a26, undefined, text(`(C) ${options.version ?? "v0.2"}`)),
          ]),
        ]
      : []),
    service(0xfee0, [packets]),
    ...(open
      ? [
          service(0x180f, [new Characteristic(0x2a19, undefined, () => [options.battery ?? 80])]),
          service(0xf055, [commands, replies]),
        ]
      : []),
  ];

  const gatt = {
    connected: false,
    async connect() {
      await pause();
      if (sleepy > 0) {
        sleepy--;
        throw failure("NetworkError", "Connection attempt failed.");
      }
      state.connects++;
      gatt.connected = true;
      return gatt;
    },
    disconnect() {
      disconnect();
    },
    async getPrimaryServices(wanted?: number) {
      await pause();
      const found = services.filter(({ uuid: id }) => wanted === undefined || id === uuid(wanted));
      if (!found.length) throw failure("NotFoundError", "No Services found.");
      return found;
    },
    async getPrimaryService(wanted: number) {
      return (await gatt.getPrimaryServices(wanted))[0];
    },
  };
  const device = Object.assign(new EventTarget(), {
    id: "fake",
    name: options.name ?? "LSLED",
    gatt,
  });
  function disconnect() {
    if (!gatt.connected) return;
    gatt.connected = false;
    authorized = false;
    received = [];
    device.dispatchEvent(new Event("gattserverdisconnected"));
  }

  const hidReports: number[] = [];
  const hidDevice = {
    vendorId: 0x0416,
    productId: 0x5020,
    productName: options.usbName ?? (open ? "LED Badge Magic" : "LSicroelectronics LS32 Custm HID"),
    opened: false,
    async open() {
      hidDevice.opened = true;
    },
    async close() {
      hidDevice.opened = false;
    },
    async sendReport(id: number, data: Uint8Array) {
      await pause();
      if (id !== 0 || data.length !== 64) throw failure("NetworkError", "Failed to write.");
      hidReports.push(...data);
      if (hidReports.length > 64 && hidReports.length >= totalOf(hidReports)) {
        state.uploads.push(new Uint8Array(hidReports.slice(0, totalOf(hidReports))));
        hidReports.length = 0;
      }
    },
  };

  const chip = options.chip ?? [0x82, 0x16];
  const chipId = [0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88];
  const key = new Uint8Array(8).fill(chipId.reduce((sum, byte) => sum + byte, 0) & 0xff);
  key[7]! += chip[0];
  let usbReply: number[] = [];
  const usbDevice = {
    vendorId: 0x4348,
    productId: 0x55e0,
    configuration: null as object | null,
    async open() {},
    async close() {},
    async selectConfiguration() {
      usbDevice.configuration = {};
    },
    async claimInterface() {},
    async transferOut(_endpoint: number, data: Uint8Array) {
      const [command, low, high] = data;
      const payload = [...data.subarray(3)];
      const reply = (...bytes: number[]) => {
        usbReply = [command!, 0, bytes.length, 0, ...bytes];
      };
      if (payload.length !== (low! | (high! << 8))) throw failure("NetworkError", "Bad length");
      const address = payload[0]! | (payload[1]! << 8) | (payload[2]! << 16);
      const plain = payload.slice(5).map((byte, i) => byte ^ key[i % 8]!);
      if (command === 0xa1) reply(...chip);
      else if (command === 0xa7) reply(0x1f, 0, ...Array(12).fill(0), 0, 2, 4, 0, ...chipId);
      else if (command === 0xa3) reply(key.reduce((sum, byte) => (sum + byte) & 0xff, 0));
      else if (command === 0xa4) {
        state.flash.fill(0xff, 0, address * 1024);
        reply(0, 0);
      } else if (command === 0xa5) {
        const erased = plain.every((_, i) => state.flash[address + i] === 0xff);
        if (erased) state.flash.set(plain, address);
        reply(erased ? 0 : 0xfe, 0);
      } else if (command === 0xa6)
        reply(plain.every((byte, i) => state.flash[address + i] === byte) ? 0 : 0xf5, 0);
      else if (command === 0xa2) {
        state.restarted = true;
        reply(0, 0);
      }
    },
    async transferIn() {
      return { data: new DataView(new Uint8Array(usbReply).buffer) };
    },
  };

  const define = (name: string, value: unknown) =>
    Object.defineProperty(navigator, name, { value, configurable: true });
  define("bluetooth", {
    getAvailability: async () => true,
    requestDevice: async () => device,
  });
  define("hid", { getDevices: async () => [hidDevice], requestDevice: async () => [hidDevice] });
  define("usb", {
    getDevices: async () => [usbDevice],
    requestDevice: async () => usbDevice,
    addEventListener() {},
    removeEventListener() {},
  });
  (globalThis as { fakeBadge?: FakeState }).fakeBadge = state;
  return state;
}
