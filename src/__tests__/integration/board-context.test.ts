import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import catalog from "../../../fixtures/hardcover-catalog.json";
import { resetDb, testDb } from "./_helpers";
import type { BookRow, HardcoverBookRaw } from "@/lib/catalog/hardcover-map";
import { books } from "@/db/schema";
import { toBookRow } from "@/lib/catalog/hardcover-map";
import { finalizeCatalog, upsertBooks } from "@/lib/catalog/store";
import { getOrCreateDaily } from "@/lib/puzzle/store";
import { lettersOnly } from "@/lib/puzzle/word";
import { boardBooks, wordBoard } from "@/server/impl/daily";

/**
 * What the board sends to the client before the game ends. Rating modes:
 * context, never ratings or popularity. Word modes: never the answer.
 */

beforeEach(async () => {
  await resetDb();
});

async function seedCatalog() {
  const db = testDb();
  const rows = (catalog.books as Array<HardcoverBookRaw>)
    .map(toBookRow)
    .filter((r): r is BookRow => r !== null);
  await upsertBooks(db, rows);
  await finalizeCatalog(db);
  return db;
}

const FORBIDDEN_KEYS =
  /"(rating|ratings|ratingsCount|ratings_count|readersCount|readers_count|users_read_count|answerIds|targetCents|inPool)"\s*:/;

describe("rating board context", () => {
  it("carries year, pages, moods, series, hook and about, and no rating data", async () => {
    const db = await seedCatalog();
    const puzzle = await getOrCreateDaily(db, "2026-12-21"); // Monday: highest
    if (puzzle.kind !== "trio") throw new Error("expected a rating board");
    const [first, second] = puzzle.books;
    await db
      .update(books)
      .set({
        description: [
          "Over 5 million copies sold. Rated 4.31 on Goodreads!",
          "A lighthouse keeper's daughter follows a logbook of storms that haven't happened yet.",
          "The #1 New York Times bestseller.",
        ].join("\n"),
        seriesName: "Skerry Light",
        seriesPosition: 1,
      })
      .where(eq(books.id, first!.id));

    const board = await boardBooks(db, puzzle.books);
    expect(board.map((b) => b.id)).toEqual(puzzle.books.map((b) => b.id));
    const json = JSON.stringify(board);
    expect(json).not.toMatch(FORBIDDEN_KEYS);
    expect(json).not.toMatch(/goodreads|bestseller|copies sold|4\.31/i);
    // No board book's own rating appears anywhere in what's sent.
    for (const b of puzzle.books)
      expect(json).not.toContain(`"${b.rating.toFixed(2)}`);

    const tile = board[0]!;
    expect(tile.hook).toBe(
      "A lighthouse keeper's daughter follows a logbook of storms that haven't happened yet.",
    );
    expect(tile.series).toEqual({ name: "Skerry Light", position: 1 });
    expect(board[1]!.series).toBeNull();
    expect(board[1]!.year).toBe(second!.year);
    for (const b of board) {
      expect(Object.keys(b).sort()).toEqual(
        [
          "about",
          "authors",
          "coverUrl",
          "genre",
          "hook",
          "id",
          "moods",
          "pages",
          "series",
          "title",
          "year",
        ].sort(),
      );
      expect(b.moods.length).toBeLessThanOrEqual(3);
    }
    // Most fixture books have a usable description.
    expect(board.filter((b) => b.hook).length).toBeGreaterThan(10);
  });
});

describe("word boards", () => {
  it("never send the answer (or any word of it) before the game ends", async () => {
    const db = await seedCatalog();
    // Tuesdays are Name the Author, Fridays Name the Title: several weeks.
    const dates = [
      "2026-12-22",
      "2026-12-25",
      "2026-12-29",
      "2027-01-01",
      "2027-01-05",
      "2027-01-08",
    ];
    for (const date of dates) {
      const puzzle = await getOrCreateDaily(db, date);
      if (puzzle.kind !== "word") throw new Error(`${date}: expected words`);
      const json = JSON.stringify(wordBoard(puzzle)).toLowerCase();
      expect(json, date).not.toContain(puzzle.answer.toLowerCase());
      const squashed = lettersOnly(puzzle.answer).toLowerCase();
      expect(json.replace(/[^a-z]/g, ""), date).not.toContain(squashed);
      for (const word of puzzle.answer.toLowerCase().split(/[^a-z']+/))
        if (word.length >= 5)
          expect(json, `${date}: "${word}"`).not.toMatch(
            new RegExp(`\\b${word}\\b`),
          );
      expect(json).not.toMatch(FORBIDDEN_KEYS);
    }
  });
});

describe("catalog curation in the pool", () => {
  it("a foreign-titled record with no English edition stays out of the pool", async () => {
    const db = await seedCatalog();
    const [poolBook] = await db
      .select()
      .from(books)
      .where(eq(books.inPool, true))
      .limit(1);
    await db
      .update(books)
      .set({
        title: "A Longa Viagem a um Pequeno Planeta Hostil",
        detailsSyncedAt: new Date(),
        englishEditionId: null,
      })
      .where(eq(books.id, poolBook!.id));
    await finalizeCatalog(db);
    const [after] = await db
      .select()
      .from(books)
      .where(eq(books.id, poolBook!.id));
    expect(after!.inPool).toBe(false);
  });

  it("a curated title and cover survive a reseed upsert", async () => {
    const db = await seedCatalog();
    const raw = (catalog.books as Array<HardcoverBookRaw>)[0]!;
    const row = toBookRow(raw)!;
    await db
      .update(books)
      .set({
        title: "Curated Title",
        coverUrl: "https://x.test/en.jpg",
        curatedAt: new Date(),
      })
      .where(eq(books.id, row.id));
    await upsertBooks(db, [row]);
    const [after] = await db.select().from(books).where(eq(books.id, row.id));
    expect(after).toMatchObject({
      title: "Curated Title",
      coverUrl: "https://x.test/en.jpg",
    });
  });
});
