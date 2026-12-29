import {
  ArrowLeft,
  ArrowRight,
  ClipboardPaste,
  Copy,
  CopyPlus,
  EllipsisVertical,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { writePackage } from "~/core/exchange";
import { type Badge, isBlankMessage, MAX_MESSAGES } from "~/core/message";
import { getText, useText } from "~/i18n";
import { copyPackage, readClipboard } from "~/platform/clipboard";
import { changeBadge, newMessage, undo } from "~/storage/library";
import { IconButton } from "../parts/button";
import { LedDisplay } from "../parts/led-display";
import { Menu } from "../parts/menu";
import { tell } from "../parts/toast";
import { useReorder } from "../parts/use-reorder";
import { previewOf } from "../preview";

interface Props {
  badge: Badge;
  selected: number;
  /** The message that is playing right now. */
  playing: number | null;
  onSelect: (id: string) => void;
}

export function moveMessage(id: string, from: number, to: number): void {
  changeBadge(
    id,
    (badge) => {
      const { messages } = badge;
      if (!messages[from] || !messages[to]) return badge;
      return { ...badge, messages: messages.toSpliced(from, 1).toSpliced(to, 0, messages[from]) };
    },
    "order",
  );
}

export async function pasteMessage(badge: Badge, onSelect: (id: string) => void): Promise<void> {
  const t = getText();
  const clip = await readClipboard();
  if (clip?.kind !== "package" || !clip.content.badges.length) return tell(t.nothingToPaste);
  const added = clip.content.badges
    .flatMap(({ messages }) => messages)
    .slice(0, MAX_MESSAGES - badge.messages.length)
    .map((message) => newMessage(message));
  if (!added.length) return tell(t.message.full);
  changeBadge(badge.id, (now) => ({ ...now, messages: [...now.messages, ...added] }));
  onSelect(added.at(-1)!.id);
}

/** All messages of the design as small badges. */
export function MessageStrip({ badge, selected, playing, onSelect }: Props) {
  const t = useText();
  const { messages, id } = badge;
  const list = useRef<HTMLUListElement>(null);
  const message = messages[selected]!;
  const full = messages.length >= MAX_MESSAGES;
  const { dragged, handlers } = useReorder((from, to) => moveMessage(id, from, to));

  useEffect(() => {
    list.current
      ?.querySelector(`[data-index="${selected}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selected]);

  const insert = (added: ReturnType<typeof newMessage>, at = messages.length) => {
    changeBadge(id, (now) => ({ ...now, messages: now.messages.toSpliced(at, 0, added) }));
    onSelect(added.id);
  };

  const remove = () => {
    changeBadge(id, (now) => ({
      ...now,
      messages: now.messages.length > 1 ? now.messages.toSpliced(selected, 1) : [newMessage()],
    }));
    const next = messages[selected + 1] ?? messages[selected - 1];
    if (next) onSelect(next.id);
    tell(t.message.deleted, { label: t.undo, run: () => undo(id) });
  };

  return (
    <div className="strip">
      <ul ref={list} className="strip__list" aria-label={t.message.list} {...handlers}>
        {messages.map((entry, i) => (
          <li key={entry.id} data-index={i} data-dragged={dragged === i || undefined}>
            <button
              type="button"
              className="strip__item"
              aria-current={i === selected || undefined}
              aria-label={
                isBlankMessage(entry)
                  ? `${t.message.number(i + 1)}, ${t.message.empty}`
                  : t.message.number(i + 1)
              }
              data-playing={playing === i || undefined}
              onClick={() => onSelect(entry.id)}
            >
              <span className="numbers">{i + 1}</span>
              <span className="strip__leds">
                <LedDisplay messages={[previewOf(entry)]} playing={false} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <IconButton
        icon={Plus}
        label={full ? t.message.full : t.message.add}
        disabled={full}
        onClick={() => insert(newMessage({ mode: message.mode, speed: message.speed }))}
      />
      <Menu
        icon={EllipsisVertical}
        label={`${t.more}: ${t.message.number(selected + 1)}`}
        items={[
          {
            label: t.duplicate,
            icon: CopyPlus,
            disabled: full,
            onSelect: () => insert(newMessage(message), selected + 1),
          },
          {
            label: t.copy,
            icon: Copy,
            onSelect: () => {
              void copyPackage(writePackage([{ name: "", messages: [message] }]));
              tell(t.message.copied);
            },
          },
          {
            label: t.message.paste,
            icon: ClipboardPaste,
            disabled: full,
            onSelect: () => void pasteMessage(badge, onSelect),
          },
          messages.length > 1 && {
            label: t.message.moveBack,
            icon: ArrowLeft,
            disabled: !selected,
            apart: true,
            onSelect: () => moveMessage(id, selected, selected - 1),
          },
          messages.length > 1 && {
            label: t.message.moveOn,
            icon: ArrowRight,
            disabled: selected === messages.length - 1,
            onSelect: () => moveMessage(id, selected, selected + 1),
          },
          { label: t.delete, icon: Trash2, danger: true, apart: true, onSelect: remove },
        ]}
      />
    </div>
  );
}
