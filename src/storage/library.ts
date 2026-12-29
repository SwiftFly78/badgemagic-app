import { create } from "zustand";
import type { Bitmap } from "~/core/bitmap";
import type { NewBadge, NewClipart, NewMessage } from "~/core/exchange";
import type { Badge, Message } from "~/core/message";
import { type Kind, type OwnClipart, readAll, readOne, type Stored, write } from "./db";

const SAVE_MS = 300;
/** Changes of the same kind within this time are undone together. */
const MERGE_MS = 1200;
const MAX_STEPS = 200;

interface History {
  past: Badge[];
  future: Badge[];
  /** What the last change was about. */
  topic?: string;
  at: number;
}

interface Library {
  status: "loading" | "ready" | "failed";
  /** The storage does not take changes anymore. */
  unsaved: boolean;
  badges: Badge[];
  cliparts: OwnClipart[];
  histories: Record<string, History>;
}

export const useLibrary = create<Library>(() => ({
  status: "loading",
  unsaved: false,
  badges: [],
  cliparts: [],
  histories: {},
}));

const { getState, setState } = useLibrary;

export function newId(): string {
  // Only there on secure pages.
  if ("randomUUID" in crypto) return crypto.randomUUID();
  return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 8)).join("");
}

const pending: { [K in Kind]: Map<string, Stored[K] | null> } = {
  badges: new Map(),
  cliparts: new Map(),
};
let timer: ReturnType<typeof setTimeout> | undefined;
const channel =
  typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel("badgemagic");

/** Writes everything that is waiting. */
export async function saveNow(): Promise<void> {
  clearTimeout(timer);
  timer = undefined;
  for (const kind of ["badges", "cliparts"] as const) {
    const entries = new Map(pending[kind] as Map<string, never>);
    if (!entries.size) continue;
    pending[kind].clear();
    try {
      await write(kind, entries);
      channel?.postMessage({ kind, ids: [...entries.keys()] });
      if (getState().unsaved) setState({ unsaved: false });
    } catch {
      // Tried again with the next change.
      for (const [id, value] of entries) if (!pending[kind].has(id)) pending[kind].set(id, value);
      setState({ unsaved: true });
    }
  }
}

function saveSoon<K extends Kind>(kind: K, id: string, value: Stored[K] | null): void {
  (pending[kind] as Map<string, Stored[K] | null>).set(id, value);
  timer ??= setTimeout(saveNow, SAVE_MS);
}

function put<K extends Kind>(kind: K, value: Stored[K]): void {
  const list = getState()[kind] as Stored[K][];
  const index = list.findIndex(({ id }) => id === value.id);
  const next = index < 0 ? [value, ...list] : list.with(index, value);
  setState({ [kind]: next } as Partial<Library>);
}

function drop(kind: Kind, id: string): void {
  const list = getState()[kind] as { id: string }[];
  setState({ [kind]: list.filter((entry) => entry.id !== id) } as Partial<Library>);
}

export async function loadLibrary(): Promise<void> {
  try {
    const { badges, cliparts } = await readAll();
    const byTime = (a: { updatedAt: number }, b: { updatedAt: number }) =>
      b.updatedAt - a.updatedAt;
    setState({
      status: "ready",
      badges: badges.sort(byTime),
      cliparts: cliparts.sort(byTime),
    });
  } catch {
    setState({ status: "failed" });
  }
}

channel?.addEventListener("message", async ({ data }) => {
  const { kind, ids } = data as { kind: Kind; ids: string[] };
  for (const id of ids) {
    const value = await readOne(kind, id).catch(() => undefined);
    if (value) put(kind, value as never);
    else drop(kind, id);
  }
});

globalThis.document?.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") void saveNow();
});

export function newMessage(change: Partial<NewMessage> = {}): Message {
  return {
    content: { kind: "text", text: "", inlays: [], font: "bold", twoLines: false },
    mode: "left",
    speed: 6,
    flash: false,
    marquee: false,
    invert: false,
    ...change,
    id: newId(),
  };
}

export function addBadge(source: Partial<NewBadge> = {}): Badge {
  const now = Date.now();
  const badge: Badge = {
    id: newId(),
    name: source.name ?? "",
    messages: source.messages?.length ? source.messages.map(newMessage) : [newMessage()],
    createdAt: now,
    updatedAt: now,
  };
  put("badges", badge);
  saveSoon("badges", badge.id, badge);
  return badge;
}

/**
 * Changes with the same topic that follow quickly become one step for undo.
 * With `session` all of them do, however long it takes.
 */
export function changeBadge(
  id: string,
  change: (badge: Badge) => Badge,
  topic?: string,
  session = false,
): void {
  const badge = getState().badges.find((entry) => entry.id === id);
  if (!badge) return;
  const changed = change(badge);
  if (changed === badge) return;
  const now = Date.now();
  const history = getState().histories[id] ?? { past: [], future: [], at: 0 };
  const merges = !!topic && history.topic === topic && (session || now - history.at < MERGE_MS);
  const next = { ...changed, updatedAt: now };
  setState(({ histories }) => ({
    histories: {
      ...histories,
      [id]: {
        past: merges ? history.past : [...history.past, badge].slice(-MAX_STEPS),
        future: [],
        topic,
        at: now,
      },
    },
  }));
  put("badges", next);
  saveSoon("badges", id, next);
}

export function changeMessage(
  badgeId: string,
  messageId: string,
  change: Partial<Message>,
  topic?: string,
  session = false,
): void {
  changeBadge(
    badgeId,
    (badge) => ({
      ...badge,
      messages: badge.messages.map((message) =>
        message.id === messageId ? { ...message, ...change } : message,
      ),
    }),
    topic && `${messageId}.${topic}`,
    session,
  );
}

function step(id: string, from: "past" | "future", to: "past" | "future"): void {
  const { badges, histories } = getState();
  const badge = badges.find((entry) => entry.id === id);
  const history = histories[id];
  const target = history?.[from].at(-1);
  if (!badge || !history || !target) return;
  const next = { ...target, updatedAt: Date.now() };
  setState({
    histories: {
      ...histories,
      [id]: {
        past: history.past,
        future: history.future,
        at: 0,
        [from]: history[from].slice(0, -1),
        [to]: [...history[to], badge],
      },
    },
  });
  put("badges", next);
  saveSoon("badges", id, next);
}

export const undo = (id: string) => step(id, "past", "future");
export const redo = (id: string) => step(id, "future", "past");

/** Returns a function that brings the badge back. */
export function removeBadge(id: string): () => void {
  const { badges } = getState();
  const index = badges.findIndex((entry) => entry.id === id);
  const badge = badges[index];
  if (!badge) return () => {};
  drop("badges", id);
  saveSoon("badges", id, null);
  return () => {
    setState(({ badges: now }) => ({ badges: now.toSpliced(index, 0, badge) }));
    saveSoon("badges", id, badge);
  };
}

export function addClipart(source: NewClipart): OwnClipart {
  const now = Date.now();
  const clipart = { id: newId(), createdAt: now, updatedAt: now, ...source };
  put("cliparts", clipart);
  saveSoon("cliparts", clipart.id, clipart);
  return clipart;
}

export function changeClipart(id: string, change: { name?: string; picture?: Bitmap }): void {
  const clipart = getState().cliparts.find((entry) => entry.id === id);
  if (!clipart) return;
  const next = { ...clipart, ...change, updatedAt: Date.now() };
  put("cliparts", next);
  saveSoon("cliparts", id, next);
}

export function removeClipart(id: string): () => void {
  const { cliparts } = getState();
  const index = cliparts.findIndex((entry) => entry.id === id);
  const clipart = cliparts[index];
  if (!clipart) return () => {};
  drop("cliparts", id);
  saveSoon("cliparts", id, null);
  return () => {
    setState(({ cliparts: now }) => ({ cliparts: now.toSpliced(index, 0, clipart) }));
    saveSoon("cliparts", id, clipart);
  };
}
