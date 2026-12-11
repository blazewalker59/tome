/**
 * Drizzle client for Node-side scripts (seeds, backfills, one-off admin jobs).
 *
 * Scripts cannot use `src/db/client.ts`: that module reads the D1 *binding*
 * off a Worker's env, which doesn't exist in a script process. Instead this
 * module hands `drizzle-orm/sqlite-proxy` a function that ships each SQL
 * statement to one of two places:
 *
 *   LOCAL (default) — the miniflare D1 under `.wrangler/state/`, the same
 *     database `bun run dev` serves and `db:migrate:local` migrates. Reached
 *     through wrangler's `getPlatformProxy`, so no credentials are needed.
 *
 *   REMOTE (opt-in) — production D1 over Cloudflare's HTTP API. Requires
 *     `--remote` (alias `--prod`) on the command line, prints a loud banner,
 *     and blocks the first query until the operator types the database name
 *     (or passes `--yes` for a deliberate non-interactive run). Needs
 *     CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_DATABASE_ID / CLOUDFLARE_D1_TOKEN in
 *     `.env.local`.
 *
 *     bun run db:seed-editor-packs                     # local
 *     bun run db:seed-editor-packs -- --remote         # production, prompts
 *
 * Scripts must `await closeDb()` when finished so the local proxy's workerd
 * process shuts down and the script can exit.
 */

import { createInterface } from "node:readline/promises";
import { config as loadEnv } from "dotenv";

import { drizzle } from "drizzle-orm/sqlite-proxy";
import * as schema from "../src/db/schema";
import {
  REMOTE_CONFIRM_PHRASE,
  isRemoteConfirmed,
  resolveDbTarget,
} from "./_target";
import type { D1Database } from "@cloudflare/workers-types";

// Load `.env.local` first (gitignored), then `.env`. First-set wins.
loadEnv({ path: ".env.local" });
loadEnv();

const { target, assumeYes } = resolveDbTarget(process.argv.slice(2));

if (target === "remote") {
  console.warn(
    "\n\x1b[41m\x1b[97m ⚠  REMOTE PRODUCTION D1 \x1b[0m  This script will write to the live database" +
      ` (${process.env.CLOUDFLARE_DATABASE_ID ?? "id from .env.local"}).\n`,
  );
} else {
  console.log(
    "[tome/scripts] Target: LOCAL D1 (.wrangler/state). Pass --remote to target production.",
  );
}

type Method = "run" | "all" | "values" | "get";
type Executor = (
  sql: string,
  params: Array<unknown>,
  method: Method,
) => Promise<{ rows: Array<Array<unknown>> }>;

let executorPromise: Promise<Executor> | null = null;
let disposeLocal: (() => Promise<void>) | null = null;

function getExecutor(): Promise<Executor> {
  executorPromise ??=
    target === "remote"
      ? confirmRemote().then(() => remoteExecutor)
      : createLocalExecutor();
  return executorPromise;
}

async function confirmRemote(): Promise<void> {
  if (assumeYes) {
    console.warn(
      "[tome/scripts] --yes given: proceeding against production without a prompt.",
    );
    return;
  }
  if (!process.stdin.isTTY) {
    throw new Error(
      "[tome/scripts] Refusing to write to production non-interactively. " +
        "Re-run in a terminal to confirm, or add --yes if this is deliberate.",
    );
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(
      `Type "${REMOTE_CONFIRM_PHRASE}" to write to PRODUCTION: `,
    );
    if (!isRemoteConfirmed(answer)) {
      throw new Error("[tome/scripts] Not confirmed — nothing was written.");
    }
  } finally {
    rl.close();
  }
}

async function createLocalExecutor(): Promise<Executor> {
  // Imported lazily so remote runs (and typecheck) don't spin up workerd.
  const { getPlatformProxy } = await import("wrangler");
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: "wrangler.jsonc",
    persist: true,
  });
  disposeLocal = () => proxy.dispose();
  const db = proxy.env.DB;
  return async (sql, params, method) => {
    const stmt = db.prepare(sql).bind(...params);
    if (method === "run") {
      await stmt.run();
      return { rows: [] };
    }
    const rows = (await stmt.raw()) as Array<Array<unknown>>;
    return { rows: method === "get" ? rows.slice(0, 1) : rows };
  };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `[tome/scripts] Missing ${name}. Remote runs reach D1 over the HTTP API and ` +
        `need CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_DATABASE_ID and ` +
        `CLOUDFLARE_D1_TOKEN in .env.local — see .env.example.`,
    );
  }
  return value;
}

interface D1ApiResult {
  success: boolean;
  errors?: Array<{ code: number; message: string }>;
  result?: Array<{ results?: Array<unknown>; success?: boolean }>;
}

/** Execute one statement against D1's HTTP API (production). */
const remoteExecutor: Executor = async (sql, params, method) => {
  const accountId = requireEnv("CLOUDFLARE_ACCOUNT_ID");
  const databaseId = requireEnv("CLOUDFLARE_DATABASE_ID");
  const token = requireEnv("CLOUDFLARE_D1_TOKEN");

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/raw`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sql, params }),
    },
  );

  const body = (await res.json()) as D1ApiResult;
  if (!res.ok || !body.success) {
    const detail =
      body.errors?.map((e) => `${e.code}: ${e.message}`).join("; ") ??
      `HTTP ${res.status}`;
    throw new Error(`[tome/scripts] D1 query failed — ${detail}\nSQL: ${sql}`);
  }

  // The `/raw` endpoint returns { results: { columns, rows } } per statement,
  // where `rows` is already an array of column-value arrays.
  const first = body.result?.[0] as
    | { results?: { columns?: Array<string>; rows?: Array<Array<unknown>> } }
    | undefined;
  const rows = first?.results?.rows ?? [];
  return { rows: method === "get" ? rows.slice(0, 1) : rows };
};

export const db = drizzle(
  async (sql, params, method) => (await getExecutor())(sql, params, method),
  { schema },
);
export { schema, target as dbTarget };

/** Shut down the local proxy (no-op for remote). Call once, at the end. */
export async function closeDb(): Promise<void> {
  if (disposeLocal) await disposeLocal();
  disposeLocal = null;
}
