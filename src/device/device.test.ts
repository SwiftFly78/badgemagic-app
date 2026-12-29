import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blank } from "~/core/bitmap";
import { encodeMessages, OPEN, ORIGINAL, type Profile, packTransfer } from "~/core/encode";
import { message } from "~/core/testing";
import { BadgeLink, chooseBadge } from "./bluetooth";
import { type FakeOptions, installFakeBadge } from "./fake";
import { downloadFirmware, type ImageKind, inspectFirmware } from "./firmware";
import { chooseBootloader, flash } from "./flasher";
import { systemOf } from "./support";
import { chooseUsbBadge, hasOpenFirmware, sendByUsb } from "./usb";

const now = new Date(2026, 11, 29, 12, 30, 15);
const bytesFor = (text: string, profile: Profile) =>
  packTransfer(encodeMessages([message(text)], profile), now);

/** Runs with skipped waiting times. */
async function run<T>(work: Promise<T>): Promise<T> {
  let done = false;
  const finish = () => {
    done = true;
  };
  work.then(finish, finish);
  while (!done) await vi.advanceTimersByTimeAsync(50);
  return work;
}

async function connect(options: FakeOptions) {
  const badge = installFakeBadge(options);
  const link = await run(BadgeLink.open(await chooseBadge()));
  return { badge, link };
}

function firmwareImage(kind: ImageKind, model = "BM1144-C") {
  const bytes = Uint8Array.from({ length: 150_001 }, (_, i) => (i * 7) & 0xff);
  const start = { full: 0, A: 0x1100, B: 0x37100 }[kind];
  new DataView(bytes.buffer).setUint32(4, start, true);
  const put = (text: string, at: number, step: number) =>
    [...text].forEach((char, i) => {
      bytes[at + i * step] = char.charCodeAt(0);
      if (step === 2) bytes[at + i * step + 1] = 0;
    });
  put("LED Badge Magic", 5000, 2);
  put(`${model} fw: v0.2-5-ge68f6f4`, 6000, 2);
  put("v0.2-5-ge68f6f4 ", 7000, 1);
  return bytes;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Bluetooth", () => {
  it("sends to the original firmware", async () => {
    const { badge, link } = await connect({ firmware: "original" });
    expect(link.details).toMatchObject({ open: false, updatable: false, name: "LSLED" });
    const steps: number[] = [];
    const bytes = bytesFor("Hello world", ORIGINAL);
    await run(link.upload(bytes, { onProgress: (done) => steps.push(done) }));
    expect(badge.uploads).toEqual([bytes]);
    expect(steps.at(-1)).toBe(1);
    expect(steps).toEqual(steps.toSorted((a, b) => a - b));
  });

  it("treats the restart of the open firmware as success", async () => {
    const { badge, link } = await connect({ firmware: "open", battery: 42, version: "v0.2-3" });
    expect(link.details).toEqual({
      name: "LSLED",
      open: true,
      updatable: false,
      version: "v0.2-3",
      connector: "usb-c",
      battery: 42,
    });
    const bytes = bytesFor("Hello", OPEN);
    await run(link.upload(bytes));
    expect(badge.uploads).toEqual([bytes]);
    expect(link.connected).toBe(false);
  });

  it("never sends pictures to the update channel", async () => {
    const { badge, link } = await connect({ firmware: "slots" });
    expect(link.details.updatable).toBe(true);
    await run(link.upload(bytesFor("Hi", OPEN)));
    expect(badge.uploads).toHaveLength(1);
    expect(badge.updateCommands).toEqual([]);
  });

  it("works for every length", async () => {
    for (let width = 8; width <= 136; width += 8) {
      const picture = blank(width);
      picture.columns.fill(0x7ff);
      const { badge, link } = await connect({ firmware: width % 16 ? "open" : "original" });
      const bytes = packTransfer(
        encodeMessages([message({ kind: "drawing", picture })], ORIGINAL),
        now,
      );
      await run(link.upload(bytes));
      expect(badge.uploads).toEqual([bytes]);
    }
  });

  it("waits until the badge is switched on", async () => {
    const { badge } = await connect({ sleepy: 5 });
    expect(badge.connects).toBe(1);
  });

  it("gives up when the badge stays off", async () => {
    installFakeBadge({ sleepy: Number.POSITIVE_INFINITY });
    const link = run(BadgeLink.open(await chooseBadge()));
    await expect(link).rejects.toMatchObject({ problem: "unreachable" });
  });

  it("can be cancelled while waiting", async () => {
    installFakeBadge({ sleepy: Number.POSITIVE_INFINITY });
    const stop = new AbortController();
    const link = run(BadgeLink.open(await chooseBadge(), stop.signal));
    setTimeout(() => stop.abort(), 3000);
    await expect(link).rejects.toMatchObject({ name: "AbortError" });
  });

  it("reports a lost connection", async () => {
    const { badge, link } = await connect({ firmware: "open", breaksAfter: 5 });
    const upload = run(link.upload(bytesFor("Hello world", OPEN)));
    await expect(upload).rejects.toMatchObject({ problem: "interrupted" });
    expect(link.lost.aborted).toBe(true);
    const again = await run(BadgeLink.open(link.device));
    await run(again.upload(bytesFor("Hello world", OPEN)));
    expect(badge.uploads).toHaveLength(1);
  });

  it("asks for the PIN until it is right", async () => {
    const { badge, link } = await connect({ firmware: "open", pin: "0427" });
    const answers = ["1111", "0427"];
    const asked: boolean[] = [];
    await run(
      link.upload(bytesFor("Hi", OPEN), {
        askPin: async (again) => {
          asked.push(again);
          return answers.shift()!;
        },
      }),
    );
    expect(asked).toEqual([false, true]);
    expect(badge.uploads).toHaveLength(1);
  });

  it("changes settings", async () => {
    const { badge, link } = await connect({ firmware: "open" });
    await run(link.setBrightness(2));
    await run(link.rename("My badge with a really long name"));
    await run(link.setAlwaysReachable(true));
    expect(badge.commands.map(([first, second]) => [first, second])).toEqual([
      [8, 1],
      [6, undefined],
      [4, 1],
      [6, undefined],
      [4, 0],
      [6, undefined],
    ]);
    expect(badge.commands[2]).toHaveLength(22);
    await expect(run(link.setBrightness(7))).rejects.toMatchObject({ problem: "rejected" });
    await run(link.powerOff());
    expect(link.connected).toBe(false);
  });

  it("mirrors a picture", async () => {
    const { badge, link } = await connect({ firmware: "open" });
    const { columns } = blank(44);
    columns[0] = 0x401;
    await run(link.startMirror());
    await run(link.mirror(columns));
    expect(badge.mirrored[0]).toHaveLength(88);
    expect(badge.mirrored[0]!.slice(0, 3)).toEqual([0x01, 0x04, 0]);
  });

  it("updates the slot that is not running", async () => {
    const { badge, link } = await connect({ firmware: "slots", runningSlot: 1 });
    expect(await run(link.runningSlot())).toBe("A");
    const image = firmwareImage("B");
    await expect(run(link.update(image, "A"))).rejects.toMatchObject({ problem: "wrong-file" });
    await run(link.update(image, "B"));
    expect(badge.slots.B.subarray(0, image.length)).toEqual(image);
    expect(badge.startedSlot).toBe("B");
    const programmed = badge.updateCommands.filter(([command]) => command === 0x80);
    expect(Math.max(...programmed.map((packet) => packet.length))).toBe(52);
  });
});

describe("USB", () => {
  it("sends reports", async () => {
    const badge = installFakeBadge({ firmware: "open" });
    const device = await chooseUsbBadge();
    expect(hasOpenFirmware(device)).toBe(true);
    const bytes = bytesFor("Hello over the cable", OPEN);
    await run(sendByUsb(device, bytes));
    expect(badge.uploads).toEqual([bytes]);
    expect(device.opened).toBe(false);
  });

  it("recognizes the original firmware", async () => {
    installFakeBadge({ firmware: "original" });
    expect(hasOpenFirmware(await chooseUsbBadge())).toBe(false);
  });

  it("explains a missing permission", async () => {
    installFakeBadge();
    const device = await chooseUsbBadge();
    device.open = async () => {
      throw new DOMException("Failed to open the device.", "NotAllowedError");
    };
    const upload = run(sendByUsb(device, bytesFor("Hi", ORIGINAL)));
    await expect(upload).rejects.toMatchObject({ problem: "no-access" });
  });
});

describe("firmware", () => {
  it("flashes and verifies", async () => {
    const badge = installFakeBadge();
    const image = firmwareImage("full");
    const steps: number[] = [];
    const device = await chooseBootloader();
    await run(flash(device, image, { onProgress: (done) => steps.push(done) }));
    expect(badge.flash.subarray(0, image.length)).toEqual(image);
    expect(badge.restarted).toBe(true);
    expect(steps).toEqual(steps.toSorted((a, b) => a - b));
  });

  it("does not touch other chips", async () => {
    const badge = installFakeBadge({ chip: [0x71, 0x16] });
    const work = run(flash(await chooseBootloader(), firmwareImage("full")));
    await expect(work).rejects.toMatchObject({ problem: "wrong-chip" });
    expect(badge.flash.every((byte) => byte === 1)).toBe(true);
  });

  it("knows the kind of a file", () => {
    for (const kind of ["full", "A", "B"] as const)
      expect(inspectFirmware(firmwareImage(kind))).toMatchObject({
        kind,
        connector: "usb-c",
        version: "v0.2-5-ge68f6f4",
      });
    expect(inspectFirmware(firmwareImage("full", "BM1144")).connector).toBe("micro-b");
  });

  it("refuses other files", () => {
    const wrong = [
      new Uint8Array(100),
      new Uint8Array(200_000),
      firmwareImage("full", "XY1144"),
      new Uint8Array([...new TextEncoder().encode("\x7fELF"), ...firmwareImage("full")]),
    ];
    for (const bytes of wrong) expect(() => inspectFirmware(bytes)).toThrow("wrong-file");
  });

  it("downloads the right file", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      return new Response(firmwareImage(url.includes("slotB") ? "B" : "full"));
    });
    const image = await downloadFirmware("usb-c", 2, "B");
    expect(image.kind).toBe("B");
    expect(urls[0]).toMatch(/\/bin\/usb-c-2key\/slotB\/badgemagic-ch582-slotB\.bin$/);
    await expect(downloadFirmware("micro-b", 4, "full")).rejects.toMatchObject({
      problem: "wrong-file",
    });
    vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
    await expect(downloadFirmware("usb-c", 2, "full")).rejects.toMatchObject({
      problem: "download-failed",
    });
  });
});

it("knows the system", () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
  expect(systemOf({ userAgent: mac, maxTouchPoints: 0 })).toBe("mac");
  expect(systemOf({ userAgent: mac, maxTouchPoints: 5 })).toBe("ios");
  expect(systemOf({ userAgent: "Mozilla/5.0 (Linux; Android 16)", maxTouchPoints: 5 })).toBe(
    "android",
  );
  expect(systemOf({ userAgent: "Mozilla/5.0 (X11; Linux x86_64)", maxTouchPoints: 0 })).toBe(
    "linux",
  );
});
