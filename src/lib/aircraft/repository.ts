/**
 * Server-only, file-backed aircraft database.
 *
 * Storage: data/aircraft-db.json (current state) + data/aircraft-db.history.jsonl
 * (append-only version history: every write records before/after snapshots of
 * the changed entity). The interface is deliberately small so it can be swapped
 * for a PostgreSQL implementation (see README) without touching callers.
 */
import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { buildSeedDatabase } from "./seed";
import type { AircraftDatabase } from "./types";

const DATA_DIR = process.env.FP_DATA_DIR || path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "aircraft-db.json");
const HISTORY_FILE = path.join(DATA_DIR, "aircraft-db.history.jsonl");
export const DOCS_DIR = path.join(DATA_DIR, "docs");

let lock: Promise<unknown> = Promise.resolve();

export async function readDb(): Promise<AircraftDatabase> {
  try {
    const raw = await fs.readFile(DB_FILE, "utf8");
    const db = JSON.parse(raw) as AircraftDatabase;
    if (db.schemaVersion !== 1) throw new Error("Unsupported database schema version");
    return db;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      const seed = buildSeedDatabase();
      await fs.mkdir(DATA_DIR, { recursive: true });
      await fs.writeFile(DB_FILE, JSON.stringify(seed, null, 2));
      return seed;
    }
    throw e;
  }
}

export interface HistoryEntry {
  at: string;
  actor: string;
  action: string;
  entity: string;
  entityId: string;
  before: unknown;
  after: unknown;
}

/** Serialised read-modify-write with history. */
export function mutateDb<T>(
  actor: string,
  fn: (db: AircraftDatabase) => { result: T; action: string; entity: string; entityId: string; before: unknown; after: unknown },
): Promise<T> {
  const run = lock.then(async () => {
    const db = await readDb();
    const r = fn(db);
    db.updatedAt = new Date().toISOString();
    const tmp = DB_FILE + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(db, null, 2));
    await fs.rename(tmp, DB_FILE);
    const entry: HistoryEntry = { at: db.updatedAt, actor, action: r.action, entity: r.entity, entityId: r.entityId, before: r.before, after: r.after };
    await fs.appendFile(HISTORY_FILE, JSON.stringify(entry) + "\n");
    return r.result;
  });
  lock = run.catch(() => undefined);
  return run;
}

export async function readHistory(limit = 200): Promise<HistoryEntry[]> {
  try {
    const raw = await fs.readFile(HISTORY_FILE, "utf8");
    return raw.trim().split("\n").filter(Boolean).slice(-limit).reverse().map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}
