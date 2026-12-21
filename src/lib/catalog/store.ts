/**
 * Catalog writes and reads against D1.
 *
 * Reseed is two steps so it fits Worker request limits and Hardcover's rate
 * limit: (1) upsert pages of books (`upsertBooks`, one call per Hardcover
 * page), then (2) `finalizeCatalog` recomputes the puzzle pool across
 * everything. Imported books and set books outside the pool are upserted
 * too (a card needs its book row) but never enter the pool.
 */

import { eq, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { BookRow } from "@/lib/catalog/hardcover-map";
import type { PuzzleBook } from "@/lib/puzzle/types";
import { books } from "@/db/schema";
import { selectPool } from "@/lib/catalog/hardcover-map";
import { looksForeignTitle } from "@/lib/catalog/quality";
import { toPuzzleBook } from "@/lib/catalog/pool";

/** Upsert metadata. Pool membership is left to `finalize`. */
export async function upsertBooks(
  db: Database,
  rows: ReadonlyArray<BookRow>,
): Promise<number> {
  // One row per statement: D1 caps bound parameters per statement at 100.
  const statements = rows.map((row) =>
    db
      .insert(books)
      .values({
        ...row,
        fetchedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: books.id,
        set: {
          slug: row.slug,
          // Curated titles/covers (English edition, see quality.ts) stick.
          title: sql`CASE WHEN ${books.curatedAt} IS NULL THEN ${row.title} ELSE ${books.title} END`,
          authors: row.authors,
          authorsText: row.authorsText,
          coverUrl: sql`CASE WHEN ${books.curatedAt} IS NULL THEN ${row.coverUrl} ELSE ${books.coverUrl} END`,
          description: row.description,
          pages: row.pages,
          releaseYear: row.releaseYear,
          genre: row.genre,
          moods: row.moods,
          rating: row.rating,
          ratingsCount: row.ratingsCount,
          readersCount: row.readersCount,
          fetchedAt: new Date(),
        },
      }),
  );
  for (let i = 0; i < statements.length; i += 50) {
    const chunk = statements.slice(i, i + 50);
    if (chunk.length > 0)
      await db.batch(chunk as [(typeof chunk)[0], ...typeof chunk]);
  }
  return rows.length;
}

/** Recompute `in_pool` for every book. */
export async function finalizeCatalog(db: Database): Promise<{
  total: number;
  pool: number;
  byGenre: Record<string, number>;
}> {
  const all = await db.select().from(books);
  const rows: Array<BookRow> = all.map((b) => ({
    id: b.id,
    slug: b.slug,
    title: b.title,
    authors: b.authors,
    authorsText: b.authorsText,
    coverUrl: b.coverUrl,
    description: b.description,
    pages: b.pages,
    releaseYear: b.releaseYear,
    genre: b.genre,
    moods: b.moods,
    rating: b.rating,
    ratingsCount: b.ratingsCount,
    readersCount: b.readersCount,
  }));
  // Records the details sync found no English edition for, with a foreign
  // title, stay out (see quality.ts): boards must read in English.
  const foreign = new Set(
    all
      .filter(
        (b) =>
          b.detailsSyncedAt !== null &&
          b.englishEditionId === null &&
          looksForeignTitle(b.title),
      )
      .map((b) => b.id),
  );
  const poolIds = new Set(
    [...selectPool(rows)].filter((id) => !foreign.has(id)),
  );
  const poolRows = rows.filter((r) => poolIds.has(r.id));
  const updates = rows.map((r) =>
    db
      .update(books)
      .set({ inPool: poolIds.has(r.id) })
      .where(eq(books.id, r.id)),
  );
  for (let i = 0; i < updates.length; i += 100) {
    const chunk = updates.slice(i, i + 100);
    if (chunk.length > 0)
      await db.batch(chunk as [(typeof chunk)[0], ...typeof chunk]);
  }

  const byGenre: Record<string, number> = {};
  for (const r of poolRows) byGenre[r.genre] = (byGenre[r.genre] ?? 0) + 1;
  return { total: rows.length, pool: poolRows.length, byGenre };
}

export async function loadPuzzlePool(db: Database): Promise<Array<PuzzleBook>> {
  const rows = await db.select().from(books).where(eq(books.inPool, true));
  return rows
    .map((b) =>
      toPuzzleBook({
        ...b,
        authors: b.authors,
        moods: b.moods,
      }),
    )
    .filter((b): b is PuzzleBook => b !== null);
}
