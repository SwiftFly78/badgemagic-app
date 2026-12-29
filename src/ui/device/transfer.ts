import { encodeMessages, OPEN, ORIGINAL, type Profile, packTransfer } from "~/core/encode";
import type { Badge } from "~/core/message";
import { extras } from "~/platform/draw-text";
import { useSettings } from "~/storage/settings";

/** The first releases of the open firmware did not center pages. */
const isFirstRelease = (version?: string) => !!version?.startsWith("v0.1");

function profileFor(open: boolean, version?: string): Profile {
  const { firmware } = useSettings.getState();
  const isOpen = firmware === "auto" ? open : firmware === "open";
  if (!isOpen) return ORIGINAL;
  return isFirstRelease(version) ? { ...OPEN, centers: false } : OPEN;
}

export function transferOf(
  { messages }: Pick<Badge, "messages">,
  open: boolean,
  version?: string,
): Uint8Array<ArrayBuffer> {
  const encoded = encodeMessages(messages, profileFor(open, version), extras);
  return packTransfer(encoded, new Date(), useSettings.getState().brightness);
}
