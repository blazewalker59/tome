import { beforeEach, describe, expect, it } from "vitest";
import { USER_ID, resetDb, seedBook, seedUser, testDb } from "./_helpers";
import type { Database } from "@/db/client";
import { economyConfig, readingEntries } from "@/db/schema";
import { _resetEconomyCache } from "@/lib/economy/config";
import { getPublishUnlockStatus } from "@/lib/packs/unlock";

/**
 * Publish unlock against a real D1: the finished-book count query and the
 * threshold read from economy_config. (Replaces unit tests that mocked both
 * the db client and the config loader.)
 */

let db: Database;

beforeEach(async () => {
  db = testDb();
  await resetDb();
  _resetEconomyCache();
  await seedUser(db);
});

async function setThreshold(n: number): Promise<void> {
  await db.insert(economyConfig).values({
    key: "current",
    value: { publishUnlock: { finishedBookThreshold: n } },
  });
}

async function logBooks(status: "finished" | "reading", n: number) {
  for (let i = 0; i < n; i++) {
    const id = `${status}-${i}`;
    await seedBook(db, { id, title: id });
    await db
      .insert(readingEntries)
      .values({ userId: USER_ID, bookId: id, status });
  }
}

describe("getPublishUnlockStatus", () => {
  it("counts only finished books and flips eligible at the threshold (>=)", async () => {
    await setThreshold(2);
    await logBooks("reading", 3);
    await logBooks("finished", 1);
    expect(await getPublishUnlockStatus(USER_ID)).toEqual({
      eligible: false,
      finishedBooks: 1,
      threshold: 2,
    });

    await seedBook(db, { id: "last", title: "last" });
    await db
      .insert(readingEntries)
      .values({ userId: USER_ID, bookId: "last", status: "finished" });
    expect(await getPublishUnlockStatus(USER_ID)).toMatchObject({
      eligible: true,
      finishedBooks: 2,
    });
  });

  it("treats a zero threshold as always unlocked", async () => {
    await setThreshold(0);
    expect(await getPublishUnlockStatus(USER_ID)).toEqual({
      eligible: true,
      finishedBooks: 0,
      threshold: 0,
    });
  });
});
