import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  USER_ID,
  resetDb,
  seedBook,
  seedPack,
  seedUser,
  testDb,
} from "./_helpers";
import type { Database } from "@/db/client";
import {
  grantShards,
  rebuildBalanceStatement,
  spendShards,
} from "@/lib/economy/ledger";
import { DEFAULTS } from "@/lib/economy/defaults";
import { shardBalances, shardEvents } from "@/db/schema";

/**
 * The shard ledger, executed against a real D1.
 *
 * The ledger's invariants (cache = SUM(delta), never negative, a refused
 * spend writes nothing), including two spends racing, are a tear model test:
 * src/__tests__/model/ledger.tear.ts. This file keeps the statement shapes
 * only a real D1 can vouch for: the batches execute at all, the partial
 * unique index matches, the cap and the cache rebuild.
 *
 * These are the tests that would have caught the "Save failed" bug. The unit
 * suite covers the same functions against a fake, which is fine for branch
 * logic but structurally cannot catch a statement that builds correctly and
 * fails at execution — which is exactly what shipped.
 */

let db: Database;

async function balanceOf(userId: string): Promise<number | null> {
  const [row] = await db
    .select({ shards: shardBalances.shards })
    .from(shardBalances)
    .where(eq(shardBalances.userId, userId));
  return row?.shards ?? null;
}

async function ledgerSum(userId: string): Promise<number> {
  const rows = await db
    .select({ delta: shardEvents.delta })
    .from(shardEvents)
    .where(eq(shardEvents.userId, userId));
  return rows.reduce((n, r) => n + r.delta, 0);
}

async function eventCount(userId: string): Promise<number> {
  const rows = await db
    .select({ id: shardEvents.id })
    .from(shardEvents)
    .where(eq(shardEvents.userId, userId));
  return rows.length;
}

beforeEach(async () => {
  db = testDb();
  await resetDb();
  // `shard_events.ref_pack_id` / `ref_book_id` are real foreign keys, so the
  // rows a ledger entry points at have to exist. Seeding them here rather
  // than passing null refs keeps the tests on the same code path production
  // uses, FK enforcement included.
  await seedPack(db, { id: "pack-1", slug: "pack-1" });
  await seedPack(db, { id: "pack-2", slug: "pack-2" });
  await seedBook(db, { id: "book-1", title: "Book One" });
  await seedBook(db, { id: "book-2", title: "Book Two" });
});

describe("spendShards", () => {
  it("executes its batch at all", async () => {
    // The regression test, stated plainly. The shipped version built its
    // conditional insert with `db.run(sql`...`)`, which drizzle's batch cannot
    // prepare — every call threw "Cannot read properties of undefined
    // (reading 'bind')". Nothing about the SQL or the types was wrong; only
    // running it revealed the problem.
    await seedUser(db, { shards: 100 });
    await expect(
      spendShards(db, USER_ID, 50, { packId: "pack-1" }),
    ).resolves.toMatchObject({ applied: true });
  });
});

describe("grantShards", () => {
  it("writes the event and rebuilds the balance from the ledger", async () => {
    await seedUser(db);

    const res = await grantShards(db, USER_ID, "welcome_grant", 200);

    expect(res.applied).toBe(true);
    expect(res.newBalance).toBe(200);
    expect(await balanceOf(USER_ID)).toBe(200);
    expect(await ledgerSum(USER_ID)).toBe(200);
  });

  it("enforces once-per-book via the partial unique index", async () => {
    // start_reading is covered by `shard_events_once_per_book_uq`, a PARTIAL
    // unique index. Whether SQLite matches an ON CONFLICT target against a
    // partial index is precisely the kind of thing a fake cannot answer.
    await seedUser(db);

    const first = await grantShards(db, USER_ID, "start_reading", 5, {
      bookId: "book-1",
    });
    const second = await grantShards(db, USER_ID, "start_reading", 5, {
      bookId: "book-1",
    });

    expect(first.applied).toBe(true);
    expect(second.applied).toBe(false);
    expect(second.reason).toBe("already_granted_for_book");
    // The second grant must not have inflated the balance.
    expect(second.newBalance).toBe(5);
    expect(await eventCount(USER_ID)).toBe(1);
    expect(await ledgerSum(USER_ID)).toBe(5);
  });

  it("allows the same reason for a different book", async () => {
    await seedUser(db);
    await grantShards(db, USER_ID, "start_reading", 5, { bookId: "book-1" });
    const other = await grantShards(db, USER_ID, "start_reading", 5, {
      bookId: "book-2",
    });
    expect(other.applied).toBe(true);
    expect(await ledgerSum(USER_ID)).toBe(10);
  });

  it("repeats uncovered reasons — two dupes of one book both refund", async () => {
    // dupe_refund is deliberately OUTSIDE the partial index, so a rip that
    // pulls the same book twice credits two separate refunds. Attaching a
    // conflict target to this reason would be an error at the database level.
    await seedUser(db);

    const a = await grantShards(db, USER_ID, "dupe_refund", 5, {
      bookId: "book-1",
    });
    const b = await grantShards(db, USER_ID, "dupe_refund", 5, {
      bookId: "book-1",
    });

    expect(a.applied).toBe(true);
    expect(b.applied).toBe(true);
    expect(await eventCount(USER_ID)).toBe(2);
    expect(await ledgerSum(USER_ID)).toBe(10);
  });

  it("self-heals a balance cache that has drifted from the ledger", async () => {
    // The property that made the Neon migration's +162 reconciliation safe:
    // because the cache is recomputed as SUM(delta) rather than incremented,
    // a wrong cached value is corrected by the next write instead of
    // compounding.
    await seedUser(db, { shards: 9999 }); // deliberately wrong
    await grantShards(db, USER_ID, "welcome_grant", 200);

    expect(await balanceOf(USER_ID)).toBe(200);
    expect(await ledgerSum(USER_ID)).toBe(200);
  });
});

describe("caps and statements batched by other callers", () => {
  it("reports cap_reached at the daily start_reading cap and writes nothing", async () => {
    await seedUser(db);
    const cap = DEFAULTS.transitions.startReading.dailyCap;
    for (let i = 0; i < cap; i++) {
      const id = `cap-book-${i}`;
      await seedBook(db, { id, title: id });
      await grantShards(db, USER_ID, "start_reading", 5, { bookId: id });
    }
    const before = await eventCount(USER_ID);

    const res = await grantShards(db, USER_ID, "start_reading", 5, {
      bookId: "book-1",
    });

    expect(res.applied).toBe(false);
    expect(res.reason).toBe("cap_reached");
    expect(res.newBalance).toBe(cap * 5);
    expect(await eventCount(USER_ID)).toBe(before);
  });

  it("rebuildBalanceStatement runs inside a batch (recordRipFn appends it)", async () => {
    await seedUser(db, { shards: 9999 }); // drifted cache
    await db.insert(shardEvents).values({
      userId: USER_ID,
      delta: 5,
      reason: "dupe_refund",
    });

    const [rows] = await db.batch([rebuildBalanceStatement(db, USER_ID)]);

    expect(rows).toEqual([{ shards: 5 }]);
    expect(await balanceOf(USER_ID)).toBe(5);
  });
});
