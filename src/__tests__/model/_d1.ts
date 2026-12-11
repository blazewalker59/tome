/**
 * A D1Database over bun:sqlite, for model tests that run in tear's Bun host.
 *
 * Why not Miniflare: wrangler's `getPlatformProxy` starts fine under Bun, but
 * `D1Database.prepare()` is a *synchronous* proxy call (Atomics.wait on a
 * worker thread, then receiveMessageOnPort). Under load Bun sometimes wakes
 * before the reply is readable, and miniflare fails with
 * `AssertionError: false == true` (dist/src/index.js, `message?.id === id`).
 * That flaked 1 in 4 parallel runs locally: unusable as a CI gate.
 *
 * What it keeps of D1's semantics, which are what the ledger depends on:
 *   - Every call is asynchronous and yields before it runs, so two requests'
 *     statements interleave at statement boundaries, as they do against D1.
 *   - Each statement is atomic, and `batch()` runs its statements in one
 *     transaction, rolled back as a whole on error (D1's only atomicity).
 *   - Result shapes match D1's (`{ results, success, meta }`; `raw()` arrays),
 *     so drizzle's D1 driver runs unmodified, including its batch preparation.
 *   - The schema is the real `./drizzle` migrations, so SQLite's own CHECKs,
 *     foreign keys, partial indexes and `unixepoch()` defaults all apply.
 *
 * tear's own Cloudflare emulation (`@anomaly/tear-cloudflare`) implements D1
 * the same way, over bun:sqlite, verified against workerd.
 */
import { Database } from "bun:sqlite";
import type { SQLQueryBindings } from "bun:sqlite";

type Param = SQLQueryBindings;

/** D1 binds booleans as 1/0; bun:sqlite wants numbers. */
function toParam(v: unknown): Param {
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v === undefined) return null;
  return v as Param;
}

/** One trip to "the database": let other in-flight requests run first. */
const io = () => new Promise<void>((resolve) => setImmediate(resolve));

class Statement {
  constructor(
    private readonly db: Database,
    readonly sql: string,
    readonly params: Array<Param> = [],
  ) {}

  bind(...values: Array<unknown>): Statement {
    return new Statement(this.db, this.sql, values.map(toParam));
  }

  /** Runs now, synchronously: the caller has already yielded. */
  execute() {
    const q = this.db.query(this.sql);
    const results = q.all(...this.params) as Array<Record<string, unknown>>;
    const changes = (
      this.db.query("select changes() as n").get() as { n: number }
    ).n;
    return {
      results,
      success: true as const,
      meta: { changes, rows_read: results.length, rows_written: changes },
    };
  }

  async all() {
    await io();
    return this.execute();
  }

  async run() {
    await io();
    return this.execute();
  }

  async first(column?: string) {
    await io();
    const row = this.execute().results[0] ?? null;
    if (row === null || column === undefined) return row;
    return row[column] ?? null;
  }

  async raw() {
    await io();
    return this.db.query(this.sql).values(...this.params) as Array<
      Array<unknown>
    >;
  }
}

export interface LocalD1 {
  d1: D1Database;
  close: () => void;
}

/** A fresh in-memory database with foreign keys on, as D1 enforces them. */
export function localD1(): LocalD1 {
  const db = new Database(":memory:");
  db.exec("pragma foreign_keys = on");
  const api = {
    prepare: (sql: string) => new Statement(db, sql),
    async batch(stmts: Array<Statement>) {
      await io();
      return db.transaction(() => stmts.map((s) => s.execute()))();
    },
    async exec(sql: string) {
      await io();
      db.exec(sql);
      return { count: 1, duration: 0 };
    },
  };
  return { d1: api as unknown as D1Database, close: () => db.close() };
}
