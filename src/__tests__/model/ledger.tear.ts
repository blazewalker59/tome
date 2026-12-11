/**
 * Model test: the shard ledger (`src/lib/economy/ledger.ts`) against a local
 * D1, with calls overlapping the way two requests from one user can.
 *
 * Each trial gets a fresh in-memory database (`./_d1.ts`: D1's API and
 * batch atomicity over bun:sqlite; see that file for why not Miniflare),
 * migrated with the same `./drizzle` SQL wrangler applies to production. The
 * production functions and drizzle's D1 driver run unmodified against it.
 * Nothing here can reach a remote database.
 *
 * Actions, over two users: `grant` (welcome_grant, 1..5), `dupeRefund`
 * (dupe_refund, the configured 5) and `spend` (a pack rip, 1..8). With
 * `concurrency: 2` a round runs two actions with `Promise.all`, so two spends
 * race on the same balance. That is the case the CAS comment on `spendShards`
 * claims is safe without a row lock.
 *
 *   bun run test:model
 *   tear test src/__tests__/model/ledger.tear.ts --runs 200
 */
import { readFileSync, readdirSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { unstable_splitSqlQuery } from "wrangler";
import { assert, choice, expect, host, test } from "@anomaly/tear/mbt";
import { localD1 } from "./_d1";
import type { Choice } from "@anomaly/tear/mbt";
import type { Database } from "@/db/client";
import type { ShardChangeResult } from "@/lib/economy/ledger";
import { dbFromD1, setWorkerEnv } from "@/db/client";
import { shardBalances, shardEvents, users } from "@/db/schema";
import { _resetEconomyCache } from "@/lib/economy/config";
import { DEFAULTS } from "@/lib/economy/defaults";
import { grantShards, spendShards } from "@/lib/economy/ledger";

const USERS = ["u1", "u2"] as const;
type User = (typeof USERS)[number];

type Act =
  | { op: "grant"; user: User; amount: number }
  | { op: "dupeRefund"; user: User }
  | { op: "spend"; user: User; amount: number };

type Reply = ShardChangeResult;

interface UserSnap {
  /** The cached balance row, or null before the user's first write. */
  balance: number | null;
  /** SUM(shard_events.delta): the source of truth. */
  ledgerSum: number;
  /** `rip` events written (one per applied spend). */
  ripEvents: number;
}
type Snap = Record<User, UserSnap>;

interface State {
  /** Spends the app reported as applied, per user. */
  appliedSpends: Record<User, number>;
}

interface App {
  db: Database;
  close: () => void;
}

const MIGRATIONS_DIR = new URL("../../../drizzle/", import.meta.url);

function migrationStatements(): Array<string> {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .flatMap((f) =>
      unstable_splitSqlQuery(readFileSync(new URL(f, MIGRATIONS_DIR), "utf8")),
    );
}

async function snapUser(db: Database, user: User): Promise<UserSnap> {
  const [bal] = await db
    .select({ shards: shardBalances.shards })
    .from(shardBalances)
    .where(eq(shardBalances.userId, user));
  const [agg] = await db
    .select({
      sum: sql<number>`coalesce(sum(${shardEvents.delta}), 0)`,
      rips: sql<number>`coalesce(sum(case when ${shardEvents.reason} = 'rip' then 1 else 0 end), 0)`,
    })
    .from(shardEvents)
    .where(eq(shardEvents.userId, user));
  return {
    balance: bal?.shards ?? null,
    ledgerSum: agg?.sum ?? 0,
    ripEvents: agg?.rips ?? 0,
  };
}

function run(db: Database, a: Act): Promise<Reply> {
  switch (a.op) {
    case "grant":
      return grantShards(db, a.user, "welcome_grant", a.amount);
    case "dupeRefund":
      return grantShards(
        db,
        a.user,
        "dupe_refund",
        DEFAULTS.dupeRefund.shardsPerDupe,
      );
    case "spend":
      return spendShards(db, a.user, a.amount);
  }
}

const ledger = host<App, Act, Reply, Snap>({
  async open() {
    const { d1, close } = localD1();
    await d1.batch(migrationStatements().map((s) => d1.prepare(s)));
    // getEconomy() (the cap check) reads through getDb(); point it here.
    setWorkerEnv({ DB: d1 });
    _resetEconomyCache();
    const db = dbFromD1(d1);
    await db.insert(users).values(
      USERS.map((id) => ({
        id,
        name: id,
        email: `${id}@example.test`,
        username: id,
      })),
    );
    return { db, close };
  },
  act: ({ db }, a) => run(db, a),
  // Real overlap: both calls are in flight against D1 at once.
  round: ({ db }, actions) => Promise.all(actions.map((a) => run(db, a))),
  async observe({ db }) {
    const [u1, u2] = await Promise.all(USERS.map((u) => snapUser(db, u)));
    return { u1, u2 };
  },
  close: (app) => app.close(),
});

export default test<Act, State, { ledger: typeof ledger }>({
  id: "shard-ledger",
  maxSteps: 10,
  concurrency: 2,
  hosts: { ledger },
  state: () => ({ appliedSpends: { u1: 0, u2: 0 } }),
  choices(): Array<Choice<Act>> {
    const out: Array<Choice<Act>> = [];
    for (const user of USERS) {
      for (const amount of [1, 3, 5])
        out.push(choice<Act>({ op: "grant", user, amount }));
      out.push(choice<Act>({ op: "dupeRefund", user }));
      // Offered at several sizes and weighted up so a round is often two
      // spends by the same user: the race the CAS claims to handle.
      for (const amount of [1, 4, 8])
        out.push(choice<Act>({ op: "spend", user, amount }, 2));
    }
    return out;
  },
  act(w, a) {
    w.hosts.ledger.send(a);
  },
  reply(w, sent, reply) {
    const a = sent.action as Act;
    const r = reply as Reply;
    if (a.op === "spend") {
      if (r.applied) {
        w.state.appliedSpends[a.user] += 1;
        assert(
          r.newBalance >= 0,
          "spend-reply-non-negative",
          `spend ${a.amount} for ${a.user} reported balance ${r.newBalance}`,
        );
      } else {
        expect(r.reason, "refusal-reason").toEqual("insufficient_shards");
      }
    } else {
      expect(r.applied, "uncapped-grant-applies").toEqual(true);
    }
  },
  check(w) {
    for (const user of USERS) {
      const s = w.snapshots.ledger[user];
      expect(s.balance ?? 0, "balance-is-ledger-sum").toEqual(s.ledgerSum);
      assert(
        (s.balance ?? 0) >= 0 && s.ledgerSum >= 0,
        "never-negative",
        `${user}: balance ${s.balance}, ledger ${s.ledgerSum}`,
      );
      expect(s.ripEvents, "refused-spend-writes-nothing").toEqual(
        w.state.appliedSpends[user],
      );
    }
  },
});
