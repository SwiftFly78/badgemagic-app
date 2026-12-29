import { type DBSchema, type IDBPDatabase, openDB } from "idb";
import type { Bitmap } from "~/core/bitmap";
import type { Badge } from "~/core/message";

/** A picture the user has drawn. */
export interface OwnClipart {
  id: string;
  name: string;
  picture: Bitmap;
  createdAt: number;
  updatedAt: number;
}

interface Schema extends DBSchema {
  badges: { key: string; value: Badge };
  cliparts: { key: string; value: OwnClipart };
}

export type Kind = "badges" | "cliparts";
export interface Stored {
  badges: Badge;
  cliparts: OwnClipart;
}

let connection: Promise<IDBPDatabase<Schema>> | undefined;

function open(): Promise<IDBPDatabase<Schema>> {
  connection ??= openDB<Schema>("badgemagic", 1, {
    upgrade(db) {
      db.createObjectStore("badges", { keyPath: "id" });
      db.createObjectStore("cliparts", { keyPath: "id" });
    },
    terminated() {
      connection = undefined;
    },
  });
  connection.catch(() => {
    connection = undefined;
  });
  return connection;
}

export async function readAll(): Promise<{ badges: Badge[]; cliparts: OwnClipart[] }> {
  const db = await open();
  const [badges, cliparts] = await Promise.all([db.getAll("badges"), db.getAll("cliparts")]);
  return { badges, cliparts };
}

export async function readOne<K extends Kind>(kind: K, id: string): Promise<Stored[K] | undefined> {
  return (await (await open()).get(kind, id)) as Stored[K] | undefined;
}

/** Stores the values, `null` deletes the entry. */
export async function write<K extends Kind>(
  kind: K,
  entries: ReadonlyMap<string, Stored[K] | null>,
): Promise<void> {
  const transaction = (await open()).transaction(kind, "readwrite");
  const store = transaction.store as unknown as {
    put(value: unknown): Promise<unknown>;
    delete(key: string): Promise<void>;
  };
  await Promise.all([
    ...[...entries].map(([id, value]) => (value ? store.put(value) : store.delete(id))),
    transaction.done,
  ]);
}
