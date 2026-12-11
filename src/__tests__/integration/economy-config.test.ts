import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { resetDb, testDb } from "./_helpers";
import type { Database } from "@/db/client";
import { economyConfig } from "@/db/schema";
import { DEFAULTS, _resetEconomyCache, getEconomy } from "@/lib/economy/config";

/**
 * getEconomy against a real D1: the JSON column round-trip, the merge over
 * DEFAULTS, the per-isolate cache and the missing-row fallback. (Replaces
 * unit tests that ran the same cases against a hand-written query fake.)
 */

let db: Database;

beforeEach(async () => {
  db = testDb();
  await resetDb();
  _resetEconomyCache();
});

afterEach(() => _resetEconomyCache());

async function store(value: unknown): Promise<void> {
  await db
    .insert(economyConfig)
    .values({ key: "current", value })
    .onConflictDoUpdate({ target: economyConfig.key, set: { value } });
}

describe("getEconomy", () => {
  it("returns DEFAULTS without caching when the row is missing", async () => {
    expect(await getEconomy()).toEqual(DEFAULTS);
    // A later seed is picked up because the missing-row path didn't cache.
    await store({ packCost: 77 });
    expect((await getEconomy()).packCost).toBe(77);
  });

  it("merges a partial, nested row over DEFAULTS", async () => {
    await store({
      welcomeGrant: 10,
      transitions: { startReading: { shards: 7 } },
    });
    const cfg = await getEconomy();
    expect(cfg.welcomeGrant).toBe(10);
    expect(cfg.transitions.startReading.shards).toBe(7);
    expect(cfg.transitions.startReading.dailyCap).toBe(
      DEFAULTS.transitions.startReading.dailyCap,
    );
    expect(cfg.packCost).toBe(DEFAULTS.packCost);
  });

  it("caches per isolate until _resetEconomyCache", async () => {
    await store({ packCost: 99 });
    const first = await getEconomy();
    await db
      .update(economyConfig)
      .set({ value: { packCost: 42 } })
      .where(eq(economyConfig.key, "current"));
    expect(await getEconomy()).toBe(first);
    _resetEconomyCache();
    expect((await getEconomy()).packCost).toBe(42);
  });
});
