import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { COLS, widthOf } from "~/core/bitmap";
import {
  findCode,
  type NewMessage,
  type Package,
  readFile,
  unpackLink,
  writePackage,
} from "~/core/exchange";
import { speedFor } from "~/core/player";
import { getText, useText } from "~/i18n";
import { type Clip, readTransfer } from "~/platform/clipboard";
import { readQrFile } from "~/platform/scanner";
import {
  addBadge,
  addClipart,
  newMessage,
  removeBadge,
  removeClipart,
  useLibrary,
} from "~/storage/library";
import { ImageDialog } from "../draw/image-dialog";
import { tell } from "../parts/toast";
import { go } from "../route";

type Target = (messages: readonly NewMessage[]) => void;

interface Received {
  /** Waits for the choice how it should look. */
  image: Blob | null;
  /** The open design, everything new is added to it. */
  target: Target | null;
}

const useReceived = create<Received>(() => ({ image: null, target: null }));

/** Lets the open design take pictures and texts that arrive from outside. */
export function useReceiver(target: Target): void {
  const latest = useRef(target);
  latest.current = target;
  useEffect(() => {
    useReceived.setState({ target: (messages) => latest.current(messages) });
    return () => useReceived.setState({ target: null });
  }, []);
}

function takeMessages(messages: readonly NewMessage[]): void {
  const { target } = useReceived.getState();
  if (target) target(messages);
  else go({ page: "design", id: addBadge({ messages: messages.map(newMessage) }).id });
}

const drawn = (content: NewMessage["content"], mode: NewMessage["mode"]): NewMessage =>
  newMessage({ content, mode });

/** What is not in the library yet, so a backup can be read twice. */
function withoutKnown({ badges, cliparts }: Package): Package {
  const library = useLibrary.getState();
  const textOf = (badge: Package["badges"][number]) => JSON.stringify(writePackage([badge]));
  const pictureOf = (clipart: Package["cliparts"][number]) =>
    JSON.stringify(writePackage([], [clipart]));
  const known = new Set([...library.badges.map(textOf), ...library.cliparts.map(pictureOf)]);
  return {
    badges: badges.filter((badge) => !known.has(textOf(badge))),
    cliparts: cliparts.filter((clipart) => !known.has(pictureOf(clipart))),
  };
}

/** Adds everything to the library and says so. */
export function keep(content: Package, failed: readonly string[] = []): void {
  const t = getText().import;
  const { badges, cliparts } = withoutKnown(content);
  const problems = failed.length ? ` ${t.failed(failed.join(", "))}` : "";
  if (!badges.length && !cliparts.length) {
    tell(t.known + problems);
    return;
  }
  // Added backwards, so the first one ends up on top.
  const restores = badges.toReversed().map((badge) => addBadge(badge).id);
  const pictures = cliparts.toReversed().map((clipart) => addClipart(clipart).id);
  const what = [
    badges.length && t.designs(badges.length),
    cliparts.length && t.cliparts(cliparts.length),
  ].filter((part) => typeof part === "string");
  tell(t.done(what.join(", ")) + problems, {
    label: getText().undo,
    run: () => {
      for (const id of restores) removeBadge(id);
      for (const id of pictures) removeClipart(id);
    },
  });
  if (!badges.length) go({ page: "cliparts" });
  else if (badges.length === 1) go({ page: "design", id: restores[0]! }, { replace: false });
  else go({ page: "designs" });
}

/** Opens a link or the text of a QR code. */
export function receiveCode(text: string): boolean {
  const code = findCode(text.trim());
  if (code) go({ page: "import", code: encodeURIComponent(code) });
  return !!code;
}

export async function receiveFiles(files: readonly File[]): Promise<boolean> {
  const all: Package = { badges: [], cliparts: [] };
  const failed: string[] = [];
  let image: File | undefined;
  for (const file of files) {
    try {
      let content: Package;
      if (file.type.startsWith("image/")) {
        const code = findCode((await readQrFile(file)) ?? "");
        if (!code) {
          image ??= file;
          continue;
        }
        content = await unpackLink(code);
      } else content = readFile(await file.text(), file.name);
      all.badges.push(...content.badges);
      all.cliparts.push(...content.cliparts);
    } catch {
      failed.push(file.name);
    }
  }
  if (all.badges.length || all.cliparts.length) keep(all, failed);
  else if (failed.length) tell(getText().import.failed(failed.join(", ")));
  if (image) useReceived.setState({ image });
  return !!image || all.badges.length + all.cliparts.length > 0;
}

/** Something from the clipboard. */
export function receiveClip(clip: Clip | null): void {
  if (clip?.kind === "package") {
    const messages = clip.content.badges.flatMap((badge) => badge.messages);
    if (useReceived.getState().target && messages.length) takeMessages(messages);
    else keep(clip.content);
  } else if (clip?.kind === "picture") {
    const { picture } = clip;
    const mode = widthOf(picture) > COLS ? "left" : "fixed";
    takeMessages([drawn({ kind: "drawing", picture }, mode)]);
  } else if (clip?.kind === "image") useReceived.setState({ image: clip.file });
  else if (clip?.kind === "text" && clip.text.trim()) {
    if (receiveCode(clip.text)) return;
    const text = clip.text.trim().slice(0, 500);
    takeMessages([
      newMessage({ content: { kind: "text", text, inlays: [], font: "bold", twoLines: false } }),
    ]);
  } else tell(getText().nothingToPaste);
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /INPUT|TEXTAREA/.test(target.tagName))
  );
}

/** Takes what is dropped or pasted anywhere on the page. */
export function Receiver() {
  const t = useText();
  const image = useReceived((received) => received.image);
  const [over, setOver] = useState(false);

  useEffect(() => {
    const isBusy = () => !!document.querySelector("dialog[open]");
    const onDrag = (event: DragEvent) => {
      const { types } = event.dataTransfer!;
      if (isBusy() || !(types.includes("Files") || types.includes("text/plain"))) return;
      if (isTyping(event.target) && !types.includes("Files")) return;
      event.preventDefault();
      setOver(true);
    };
    const onLeave = (event: DragEvent) => {
      if (!event.relatedTarget) setOver(false);
    };
    const onDrop = (event: DragEvent) => {
      setOver(false);
      if (event.defaultPrevented || isBusy()) return;
      const data = event.dataTransfer!;
      if (isTyping(event.target) && !data.files.length) return;
      event.preventDefault();
      if (data.files.length) void receiveFiles([...data.files]);
      else receiveClip(readTransfer(data));
    };
    const onPaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || isBusy() || isTyping(event.target)) return;
      event.preventDefault();
      receiveClip(readTransfer(event.clipboardData));
    };
    addEventListener("dragover", onDrag);
    addEventListener("dragleave", onLeave);
    addEventListener("drop", onDrop);
    addEventListener("paste", onPaste);
    return () => {
      removeEventListener("dragover", onDrag);
      removeEventListener("dragleave", onLeave);
      removeEventListener("drop", onDrop);
      removeEventListener("paste", onPaste);
    };
  }, []);

  const close = () => useReceived.setState({ image: null });
  return (
    <>
      {over && (
        <div className="drop" aria-hidden="true">
          <p>{t.import.drop}</p>
        </div>
      )}
      {image && (
        <ImageDialog
          file={image}
          frames="allowed"
          onClose={close}
          onDone={(pictures, duration) => {
            close();
            const [picture] = pictures;
            const wide = widthOf(picture!) > COLS;
            takeMessages([
              duration
                ? {
                    ...drawn({ kind: "frames", frames: pictures }, "animation"),
                    speed: speedFor(duration),
                  }
                : drawn({ kind: "drawing", picture: picture! }, wide ? "left" : "fixed"),
            ]);
          }}
        />
      )}
    </>
  );
}
