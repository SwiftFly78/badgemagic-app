import { presetOf } from "~/core/animations";
import { type Encoded, encodeMessage, MAX_BYTES, OPEN, sizeOf } from "~/core/encode";
import { type Badge, isBlankMessage, type Message } from "~/core/message";
import { INLAY, layoutText } from "~/core/text";
import { getText } from "~/i18n";
import { extras } from "~/platform/draw-text";

const encoded = new WeakMap<Message, Encoded>();

/** What the open firmware would play. Messages never change, so the result can be kept. */
export function previewOf(message: Message): Encoded {
  let result = encoded.get(message);
  if (!result) {
    result = encodeMessage(message, OPEN, extras);
    encoded.set(message, result);
  }
  return result;
}

export function previewsOf(messages: readonly Message[]): Encoded[] {
  return messages.map(previewOf).filter(({ columns }) => columns.length);
}

/** How much of the memory is used, from 0 to 1. More than 1 cannot be sent. */
export function loadOf(badge: Badge): number {
  return sizeOf(previewsOf(badge.messages)) / MAX_BYTES;
}

export function missingOf({ content }: Message): string[] {
  return content.kind === "text" ? layoutText(content, true, extras).missing : [];
}

/** The given name, or one made from the content. */
export function titleOf(badge: Pick<Badge, "name" | "messages">): string {
  if (badge.name) return badge.name;
  const { designs: t, animation } = getText();
  const words = badge.messages
    .map(({ content }) => (content.kind === "text" ? content.text : ""))
    .join(" ")
    .replaceAll(INLAY, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (words) return words.length > 60 ? `${words.slice(0, 58).trimEnd()} …` : words;
  const filled = badge.messages.find((message) => !isBlankMessage(message));
  if (!filled) return t.empty;
  if (filled.content.kind !== "frames") return t.drawing;
  const preset = presetOf(filled.content.frames);
  return (preset && animation.names[preset.id]) ?? t.animation;
}
