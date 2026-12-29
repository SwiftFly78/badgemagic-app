import { create } from "zustand";
import { changeSettings, useSettings } from "~/storage/settings";
import { BadgeLink, knownBadges } from "./bluetooth";

interface Session {
  /** The badge that was used last. */
  device?: BluetoothDevice;
  /** Only there while the badge is connected. */
  link?: BadgeLink;
  /** The badge shows what the app shows. */
  mirroring: boolean;
}

export const useSession = create<Session>(() => ({ mirroring: false }));

/** Uses the open connection when there is one. */
export async function connect(device: BluetoothDevice, signal?: AbortSignal): Promise<BadgeLink> {
  const { link } = useSession.getState();
  if (link?.connected && link.device === device) return link;
  link?.close();
  useSession.setState({ device, link: undefined });
  const opened = await BadgeLink.open(device, signal);
  opened.lost.addEventListener("abort", () => {
    if (useSession.getState().link === opened)
      useSession.setState({ link: undefined, mirroring: false });
  });
  useSession.setState({ link: opened });
  changeSettings({ badge: device.id });
  return opened;
}

export function disconnect(): void {
  useSession.getState().link?.close();
}

/** The badge from last time, if the browser still gives access to it. */
export async function lastBadge(): Promise<BluetoothDevice | undefined> {
  const { device } = useSession.getState();
  if (device) return device;
  const { badge } = useSettings.getState();
  return (await knownBadges()).find(({ id }) => id === badge);
}

let waiting: Uint16Array | undefined;
let busy = false;

/** Shows a picture on the badge, only the latest one matters when it is slow. */
export async function mirror(columns: Uint16Array): Promise<void> {
  waiting = columns;
  if (busy) return;
  busy = true;
  try {
    for (;;) {
      const { link, mirroring } = useSession.getState();
      const next = waiting;
      waiting = undefined;
      if (!next || !link || !mirroring) break;
      await link.mirror(next);
    }
  } catch {
    useSession.setState({ mirroring: false });
  } finally {
    busy = false;
  }
}

export async function setMirroring(on: boolean): Promise<void> {
  const { link } = useSession.getState();
  if (!link) return;
  if (on) await link.startMirror();
  else await link.stopMirror();
  useSession.setState({ mirroring: on });
}
