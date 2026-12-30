import {
  ArrowLeft,
  Copy,
  EllipsisVertical,
  Film,
  ListVideo,
  type LucideIcon,
  Pause,
  Pencil,
  Play,
  Redo2,
  Send,
  Share2,
  Trash2,
  TriangleAlert,
  Type,
  Undo2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Badge, Content, Message } from "~/core/message";
import { percent, useText } from "~/i18n";
import {
  addBadge,
  changeBadge,
  changeMessage,
  redo,
  removeBadge,
  undo,
  useLibrary,
} from "~/storage/library";
import { Button, IconButton } from "../parts/button";
import { Choice, Note } from "../parts/controls";
import { LedDisplay, prefersCalm } from "../parts/led-display";
import { Menu } from "../parts/menu";
import { tell } from "../parts/toast";
import { loadOf, previewsOf, titleOf } from "../preview";
import { go, goBack } from "../route";
import { SendDialog } from "../send/send-dialog";
import { useReceiver } from "../share/receive";
import { ShareDialog } from "../share/share-dialog";
import { addMessages, MessageStrip } from "./message-strip";
import { MotionPanel } from "./motion-panel";
import { AnimationPanel, DrawingPanel, EMPTY_DRAWING, EMPTY_FRAMES } from "./picture-panels";
import { TextPanel } from "./text-panel";
import "./design.css";

/** Returning from the drawing shows the same message again. */
const lastSelected = new Map<string, string>();
/** Content that was replaced by another kind comes back when the user changes their mind. */
const drafts = new Map<
  string,
  Partial<Record<Content["kind"], Pick<Message, "content" | "mode">>>
>();

const EMPTY: Record<Content["kind"], Content> = {
  text: { kind: "text", text: "", inlays: [], font: "bold", twoLines: false },
  drawing: EMPTY_DRAWING,
  frames: EMPTY_FRAMES,
};

const KINDS: {
  value: Content["kind"];
  name: "text" | "drawing" | "animation";
  icon: LucideIcon;
}[] = [
  { value: "text", name: "text", icon: Type },
  { value: "drawing", name: "drawing", icon: Pencil },
  { value: "frames", name: "animation", icon: Film },
];

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /INPUT|TEXTAREA/.test(target.tagName))
  );
}

function useKeys(id: string, togglePlaying: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && (key === "z" || key === "y")) {
        event.preventDefault();
        if (key === "y" || event.shiftKey) redo(id);
        else undo(id);
      } else if (
        key === " " &&
        !isTyping(event.target) &&
        !(event.target instanceof HTMLButtonElement)
      ) {
        event.preventDefault();
        togglePlaying();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
}

function Designer({ badge }: { badge: Badge }) {
  const t = useText();
  const { id, messages } = badge;
  const history = useLibrary((library) => library.histories[id]);
  const [selectedId, setSelectedId] = useState(() => lastSelected.get(id));
  const [playing, setPlaying] = useState(() => !prefersCalm());
  const [all, setAll] = useState(false);
  const [playingIndex, setPlayingIndex] = useState(0);
  const [open, setOpen] = useState<"send" | "share" | null>(null);
  const selected = Math.max(
    0,
    messages.findIndex((message) => message.id === selectedId),
  );
  const message = messages[selected]!;
  const several = messages.length > 1;
  const playsAll = all && several;
  const title = titleOf(badge);
  const load = loadOf(badge);
  const sendable = load <= 1 && previewsOf(messages).length > 0;

  const shown = useMemo(
    () => (playsAll ? previewsOf(messages) : previewsOf([message])),
    [playsAll, messages, message],
  );
  const start = playsAll ? "all" : `${message.id} ${message.mode} ${message.content.kind}`;

  const select = (messageId: string) => {
    lastSelected.set(id, messageId);
    setSelectedId(messageId);
    setAll(false);
  };
  const change = (next: Partial<Message>, topic?: string) =>
    changeMessage(id, message.id, next, topic);

  const keepDraft = () => {
    const { content, mode } = message;
    const kept = { ...drafts.get(message.id), [content.kind]: { content, mode } };
    drafts.set(message.id, kept);
    return kept;
  };

  const drawText = (content: Content) => {
    keepDraft();
    changeBadge(id, (now) => ({
      ...now,
      name: titleOf(now),
      messages: now.messages.map((entry) =>
        entry.id === message.id ? { ...entry, content } : entry,
      ),
    }));
    go({ page: "draw", id, messageId: message.id });
  };

  const changeKind = (kind: Content["kind"]) => {
    if (kind === message.content.kind) return;
    const kept = keepDraft();
    change(
      kept[kind] ?? {
        content: EMPTY[kind],
        mode:
          kind === "frames" ? "animation" : message.mode === "animation" ? "left" : message.mode,
      },
    );
  };

  useKeys(id, () => setPlaying((now) => !now));
  useReceiver((added) => addMessages(badge, added, select));

  const sendButton = (
    <Button
      look="primary"
      icon={Send}
      className="send"
      disabled={!sendable}
      onClick={() => setOpen("send")}
    >
      {t.send.title}
    </Button>
  );

  return (
    <div className="page designer">
      <header className="page__band on-band">
        <div className="page__head">
          <IconButton icon={ArrowLeft} label={t.back} onClick={() => goBack({ page: "designs" })} />
          <h1 className="hidden">{title}</h1>
          <input
            className="designer__name"
            aria-label={t.design.name}
            title={t.design.name}
            value={badge.name}
            placeholder={title}
            maxLength={80}
            enterKeyHint="done"
            onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            onChange={(event) =>
              changeBadge(id, (now) => ({ ...now, name: event.target.value }), "name")
            }
          />
          <IconButton
            icon={Undo2}
            label={t.undo}
            keys="Ctrl+Z"
            disabled={!history?.past.length}
            onClick={() => undo(id)}
          />
          <IconButton
            icon={Redo2}
            label={t.redo}
            keys="Ctrl+Y"
            disabled={!history?.future.length}
            onClick={() => redo(id)}
          />
          <Menu
            icon={EllipsisVertical}
            label={t.more}
            items={[
              { label: t.share.title, icon: Share2, onSelect: () => setOpen("share") },
              {
                label: t.duplicate,
                icon: Copy,
                onSelect: () => {
                  const copy = addBadge({ name: t.designs.copyOf(title), messages });
                  go({ page: "design", id: copy.id }, { replace: true });
                },
              },
              {
                label: t.delete,
                icon: Trash2,
                danger: true,
                apart: true,
                onSelect: () => {
                  const restore = removeBadge(id);
                  goBack({ page: "designs" });
                  tell(t.designs.deleted(title), { label: t.undo, run: restore });
                },
              },
            ]}
          />
          {sendButton}
        </div>
        <div className="stage">
          <div className="stage__case case">
            <LedDisplay
              messages={shown}
              playing={playing}
              start={start}
              label={t.preview.label}
              live
              onIndex={setPlayingIndex}
            />
          </div>
          <div className="stage__side">
            <div className="stage__bar">
              <IconButton
                icon={playing ? Pause : Play}
                label={playing ? t.preview.pause : t.preview.play}
                onClick={() => setPlaying(!playing)}
              />
              {several && (
                <Button
                  icon={ListVideo}
                  className="button--shrinks"
                  title={t.preview.all}
                  aria-pressed={all}
                  onClick={() => setAll(!all)}
                >
                  <span>{t.preview.all}</span>
                </Button>
              )}
              {load > 0.5 && load <= 1 && (
                <span className="small numbers">
                  {t.preview.memory(percent(Math.ceil(load * 100)))}
                </span>
              )}
            </div>
            <MessageStrip
              badge={badge}
              selected={selected}
              playing={playsAll && playing ? playingIndex : null}
              onSelect={select}
            />
          </div>
        </div>
      </header>
      <div className="page__sheet">
        {load > 1 && (
          <Note icon={TriangleAlert} tone="danger">
            {t.preview.tooLarge}
          </Note>
        )}
        <div className="designer__columns">
          <section className="section designer__content">
            <Choice
              label={t.message.kind}
              value={message.content.kind}
              options={KINDS.map(({ value, name, icon }) => ({
                value,
                icon,
                label: t.message[name],
              }))}
              onChange={changeKind}
            />
            {message.content.kind === "text" ? (
              <TextPanel
                key={message.id}
                message={message}
                content={message.content}
                onChange={change}
                onDraw={drawText}
              />
            ) : message.content.kind === "drawing" ? (
              <DrawingPanel
                badgeId={id}
                message={message}
                content={message.content}
                onChange={change}
              />
            ) : (
              <AnimationPanel
                badgeId={id}
                message={message}
                content={message.content}
                onChange={change}
              />
            )}
          </section>
          <div className="designer__motion">
            <MotionPanel message={message} onChange={change} />
          </div>
        </div>
      </div>
      <footer className="designer__send">{sendButton}</footer>
      {open === "send" && <SendDialog badge={badge} onClose={() => setOpen(null)} />}
      {open === "share" && <ShareDialog badge={badge} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function DesignPage({ id }: { id: string }) {
  const t = useText();
  const status = useLibrary((library) => library.status);
  const badge = useLibrary((library) => library.badges.find((entry) => entry.id === id));
  if (badge) return <Designer key={id} badge={badge} />;
  return (
    <div className="page">
      <header className="page__band on-band">
        <div className="page__head">
          <IconButton icon={ArrowLeft} label={t.back} onClick={() => goBack({ page: "designs" })} />
          <h1>{status === "loading" ? "" : t.design.missing}</h1>
        </div>
      </header>
      <div className="page__sheet">
        {status !== "loading" && <p className="hint">{t.design.missingHint}</p>}
      </div>
    </div>
  );
}
