import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fromRows } from "~/core/bitmap";
import { readAll } from "./db";
import {
  addBadge,
  addClipart,
  changeBadge,
  changeMessage,
  loadLibrary,
  redo,
  removeBadge,
  saveNow,
  undo,
  useLibrary,
} from "./library";
import { readSettings } from "./settings";

const get = (id: string) => useLibrary.getState().badges.find((badge) => badge.id === id)!;
const rename = (id: string, name: string, topic?: string) =>
  changeBadge(id, (badge) => ({ ...badge, name }), topic);

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

it("keeps badges and cliparts", async () => {
  const badge = addBadge({ name: "One" });
  const clipart = addClipart({ name: "Dot", picture: fromRows(["#"]) });
  changeMessage(badge.id, badge.messages[0]!.id, { mode: "laser" });
  await saveNow();
  useLibrary.setState({ badges: [], cliparts: [], histories: {} });
  await loadLibrary();
  expect(get(badge.id).messages[0]!.mode).toBe("laser");
  expect(useLibrary.getState().cliparts).toEqual([clipart]);
});

it("undoes changes of one kind together", () => {
  const { id } = addBadge({ name: "a" });
  rename(id, "ab", "name");
  vi.advanceTimersByTime(300);
  rename(id, "abc", "name");
  vi.advanceTimersByTime(5000);
  rename(id, "abcd", "name");
  rename(id, "other");
  undo(id);
  expect(get(id).name).toBe("abcd");
  undo(id);
  expect(get(id).name).toBe("abc");
  undo(id);
  expect(get(id).name).toBe("a");
  undo(id);
  redo(id);
  expect(get(id).name).toBe("abc");
  redo(id);
  redo(id);
  expect(get(id).name).toBe("other");
  undo(id);
  rename(id, "new");
  redo(id);
  expect(get(id).name).toBe("new");
});

it("brings a deleted badge back to its place", async () => {
  const ids = ["x", "y", "z"].map((name) => addBadge({ name }).id);
  const before = useLibrary.getState().badges;
  const restore = removeBadge(ids[1]!);
  await saveNow();
  expect((await readAll()).badges.some(({ id }) => id === ids[1])).toBe(false);
  restore();
  await saveNow();
  expect(useLibrary.getState().badges).toEqual(before);
  expect((await readAll()).badges.some(({ id }) => id === ids[1])).toBe(true);
});

it("repairs damaged settings", () => {
  expect(readSettings("{oops").led).toBe("red");
  expect(readSettings('{"led":"mauve","theme":"dark","language":"de"}')).toMatchObject({
    led: "red",
    theme: "dark",
    language: "de",
  });
  expect(readSettings("null").brightness).toBe(100);
});
