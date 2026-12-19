/**
 * Catalog writes and reads against D1.
 *
 * Reseed is two steps so it fits Worker request limits and Hardcover's rate
 * limit: (1) upsert pages of books (`upsertBooks`, one call per Hardcover
 * page), then (2) `finalizeCatalog` recomputes the pool and rarity across
 * everything. Imported books that aren't in the curated pool are upserted
 * too (a card needs its book row) and get a rarity from the pool's
 * thresholds, but never enter the pool.
 */

import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { Rarity } from "@/db/schema";
import type { BookRow } from "@/lib/catalog/hardcover-map";
import type { PuzzleBook } from "@/lib/puzzle/types";
import { books } from "@/db/schema";
import {
  assignRarities,
  rarityFor,
  rarityThresholds,
  selectPool,
} from "@/lib/catalog/hardcover-map";
import { toPuzzleBook } from "@/lib/catalog/pool";

/** Upsert metadata. Pool membership and rarity are left to `finalize`. */
export async function upsertBooks(
  db: Database,
  rows: ReadonlyArray<BookRow>,
  options: { rarity?: (row: BookRow) => Rarity } = {},
): Promise<number> {
  // One row per statement: D1 caps bound parameters per statement at 100.
  const statements = rows.map((row) =>
    db
      .insert(books)
      .values({
        ...row,
        rarity: options.rarity?.(row) ?? "common",
        fetchedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: books.id,
        set: {
          slug: row.slug,
          title: row.title,
          authors: row.authors,
          authorsText: row.authorsText,
          coverUrl: row.coverUrl,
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

/** Recompute `in_pool` and `rarity` for every book. */
export async function finalizeCatalog(db: Database): Promise<{
  total: number;
  pool: number;
  byRarity: Record<string, number>;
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
  const poolIds = selectPool(rows);
  const poolRows = rows.filter((r) => poolIds.has(r.id));
  const rarities = assignRarities(poolRows);
  const thresholds = rarityThresholds(poolRows.map((r) => r.readersCount));

  const updates = rows.map((r) =>
    db
      .update(books)
      .set({
        inPool: poolIds.has(r.id),
        rarity: rarities.get(r.id) ?? rarityFor(r.readersCount, thresholds),
      })
      .where(eq(books.id, r.id)),
  );
  for (let i = 0; i < updates.length; i += 100) {
    const chunk = updates.slice(i, i + 100);
    if (chunk.length > 0)
      await db.batch(chunk as [(typeof chunk)[0], ...typeof chunk]);
  }

  const byRarity: Record<string, number> = {};
  const byGenre: Record<string, number> = {};
  for (const r of poolRows) {
    const rarity = rarities.get(r.id)!;
    byRarity[rarity] = (byRarity[rarity] ?? 0) + 1;
    byGenre[r.genre] = (byGenre[r.genre] ?? 0) + 1;
  }
  return { total: rows.length, pool: poolRows.length, byRarity, byGenre };
}

/** Rarity for books added outside a reseed (imports), from pool thresholds. */
export async function rarityLookup(
  db: Database,
): Promise<(row: BookRow) => Rarity> {
  const pool = await db
    .select({ readers: books.readersCount })
    .from(books)
    .where(eq(books.inPool, true));
  const thresholds = rarityThresholds(pool.map((p) => p.readers));
  return (row) => rarityFor(row.readersCount, thresholds);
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
