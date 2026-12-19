import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import catalog from "../../../fixtures/hardcover-catalog.json";
import library from "../../../fixtures/hardcover-library.json";
import { resetDb, seedUser, testDb } from "./_helpers";
import type {
  BookRow,
  HardcoverBookRaw,
  HardcoverUserBook,
} from "@/lib/catalog/hardcover-map";
import { books, cards, dailyPuzzles, packs, users } from "@/db/schema";
import { toBookRow } from "@/lib/catalog/hardcover-map";
import {
  finalizeCatalog,
  loadPuzzlePool,
  upsertBooks,
} from "@/lib/catalog/store";
import { runImport } from "@/lib/cards/import";
import {
  CatalogEmptyError,
  getOrCreateDaily,
  recordPlay,
} from "@/lib/puzzle/store";

beforeEach(async () => {
  await resetDb();
});

async function seedCatalog() {
  const db = testDb();
  const rows = (catalog.books as Array<HardcoverBookRaw>)
    .map(toBookRow)
    .filter((r): r is BookRow => r !== null);
  await upsertBooks(db, rows);
  return finalizeCatalog(db);
}

describe("catalog reseed", () => {
  it("upserts Hardcover rows, then picks the pool and readership rarity", async () => {
    const result = await seedCatalog();
    expect(result.total).toBe(79);
    expect(result.pool).toBeGreaterThan(50);
    expect(result.byRarity.common).toBeGreaterThan(
      result.byRarity.legendary ?? 0,
    );
    const pool = await loadPuzzlePool(testDb());
    expect(pool).toHaveLength(result.pool);
  });

  it("re-running is idempotent", async () => {
    const a = await seedCatalog();
    const b = await seedCatalog();
    expect(b).toEqual(a);
  });
});

describe("daily puzzle store", () => {
  it("refuses to generate from an empty catalog", async () => {
    await expect(
      getOrCreateDaily(testDb(), "2026-12-21"),
    ).rejects.toBeInstanceOf(CatalogEmptyError);
  });

  it("generates once and freezes the puzzle, even if the catalog changes", async () => {
    await seedCatalog();
    const db = testDb();
    const first = await getOrCreateDaily(db, "2026-12-21"); // a Monday: highest
    expect(first.mode).toBe("highest");
    await db.delete(books).where(eq(books.inPool, false));
    await db.update(books).set({ rating: 1.5 });
    expect(await getOrCreateDaily(db, "2026-12-21")).toEqual(first);
    expect(await db.select().from(dailyPuzzles)).toHaveLength(1);
  });

  it("follows the weekly rotation, words included", async () => {
    await seedCatalog();
    const db = testDb();
    const tue = await getOrCreateDaily(db, "2026-12-22");
    const fri = await getOrCreateDaily(db, "2026-12-25");
    expect(tue.kind === "word" && tue.mode).toBe("author");
    expect(fri.kind === "word" && fri.mode).toBe("title");
  });

  it("records a finished game once per player per day", async () => {
    const db = testDb();
    const u = await seedUser(db);
    const play = {
      userId: u,
      date: "2026-12-21",
      moves: [[1, 2, 3]],
      hints: false,
      won: false,
    };
    expect(await recordPlay(db, play)).toBe(true);
    expect(await recordPlay(db, { ...play, won: true })).toBe(false);
  });
});

describe("Hardcover import", () => {
  it("turns a library into cards, numbers the read ones, and grants a First Edition", async () => {
    await seedCatalog();
    const db = testDb();
    const u = await seedUser(db);
    const summary = await runImport(
      db,
      u,
      library.username,
      library.user_books as Array<HardcoverUserBook>,
    );
    expect(summary).toMatchObject({
      read: 15,
      reading: 2,
      wantToRead: 9,
      newCards: 26,
      firstEditionPack: true,
    });

    const mine = await db.select().from(cards).where(eq(cards.userId, u));
    const bound = mine.filter((c) => c.state === "bound");
    expect(bound).toHaveLength(15);
    expect(bound.every((c) => c.preTome && c.readerNumber === 1)).toBe(true);

    const [pack] = await db.select().from(packs).where(eq(packs.userId, u));
    expect(pack).toMatchObject({ kind: "first_edition", ref: "import" });
    expect(pack!.bookIds).toHaveLength(5);

    const [me] = await db.select().from(users).where(eq(users.id, u));
    expect(me!.hardcoverUsername).toBe(library.username);
  });

  it("re-importing adds nothing new and grants no second First Edition", async () => {
    await seedCatalog();
    const db = testDb();
    const u = await seedUser(db);
    await runImport(
      db,
      u,
      library.username,
      library.user_books as Array<HardcoverUserBook>,
    );
    const again = await runImport(
      db,
      u,
      library.username,
      library.user_books as Array<HardcoverUserBook>,
    );
    expect(again).toMatchObject({ newCards: 0, firstEditionPack: false });
    expect(
      await db.select().from(packs).where(eq(packs.userId, u)),
    ).toHaveLength(1);
  });

  it("stores books it hasn't seen (outside the pool) so their cards resolve", async () => {
    const db = testDb();
    const u = await seedUser(db);
    const one: HardcoverUserBook = {
      status_id: 3,
      book: {
        id: 999_001,
        title: "A Very Obscure Book",
        cached_contributors: [{ author: { name: "Nobody Famous" } }],
        ratings_count: 3,
      },
    };
    await runImport(db, u, "someone", [one]);
    const [b] = await db.select().from(books).where(eq(books.id, 999_001));
    expect(b).toMatchObject({ title: "A Very Obscure Book", inPool: false });
  });
});
