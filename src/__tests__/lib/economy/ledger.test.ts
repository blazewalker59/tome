import { describe, expect, it } from "vitest";
import type { Db } from "@/lib/economy/ledger";
import { grantShards, spendShards } from "@/lib/economy/ledger";

/**
 * Argument validation only: both functions refuse a non-positive amount
 * before touching the database (so no database is passed). Everything that
 * reads or writes runs on a real D1: the invariants in
 * src/__tests__/model/ledger.tear.ts, the statement shapes in
 * src/__tests__/integration/ledger.test.ts.
 */
const noDb = {} as Db;

describe("ledger argument validation", () => {
  it("grantShards throws when amount is zero or negative", async () => {
    await expect(grantShards(noDb, "u1", "welcome_grant", 0)).rejects.toThrow(
      /amount must be positive/,
    );
    await expect(grantShards(noDb, "u1", "welcome_grant", -5)).rejects.toThrow(
      /amount must be positive/,
    );
  });

  it("spendShards throws when amount is zero or negative", async () => {
    await expect(spendShards(noDb, "u1", 0)).rejects.toThrow(
      /amount must be positive/,
    );
    await expect(spendShards(noDb, "u1", -1)).rejects.toThrow(
      /amount must be positive/,
    );
  });
});
