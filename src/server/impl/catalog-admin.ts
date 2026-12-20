/**
 * Admin catalog tools: stats, a read-only Hardcover probe, and the reseed.
 * Every handler calls `requireAdmin()` before anything else.
 *
 * The reseed runs inside the Worker because that's where the Hardcover token
 * lives. It's page-at-a-time (the admin page loops), so each request stays
 * short and the client shows progress:
 *   reseedPage(0..19)  → upsert up to 2,000 most-read books (≥50 ratings)
 *   finalize()         → pick the puzzle pool
 */

import { asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { BookRow } from "@/lib/catalog/hardcover-map";
import { books, dailyPuzzles, setBooks } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { toBookRow } from "@/lib/catalog/hardcover-map";
import { finalizeCatalog, upsertBooks } from "@/lib/catalog/store";
import { modeForDate, tomeToday } from "@/lib/puzzle/schedule";
import { RESEED_PAGES, catalogPage, sourceKind } from "@/server/catalog-source";
import { pickSeries } from "@/lib/catalog/series";
import {
  PAGE_SIZE,
  fetchDescriptions,
  fetchSeriesRows,
  hasHardcoverToken,
  liveVariants,
} from "@/server/hardcover";

export async function stats(db: Database) {
  await requireAdmin();
  const [totals] = await db
    .select({
      total: sql<number>`count(*)`,
      pool: sql<number>`sum(case when ${books.inPool} then 1 else 0 end)`,
    })
    .from(books);
  const genres = await db
    .select({ genre: books.genre, n: sql<number>`count(*)` })
    .from(books)
    .where(eq(books.inPool, true))
    .groupBy(books.genre)
    .orderBy(sql`count(*) desc`);
  const today = tomeToday();
  const [puzzle] = await db
    .select({ mode: dailyPuzzles.mode })
    .from(dailyPuzzles)
    .where(eq(dailyPuzzles.date, today));
  return {
    source: await sourceKind().catch(() => "missing-token" as const),
    total: totals?.total ?? 0,
    pool: totals?.pool ?? 0,
    genres,
    today,
    todayMode: modeForDate(today),
    todayGenerated: Boolean(puzzle),
    variants: liveVariants(),
  };
}

/** Fetch the first page and map it, writing nothing. */
export async function probe() {
  await requireAdmin();
  const raw = await catalogPage(0);
  const rows = raw.map(toBookRow).filter((r): r is BookRow => r !== null);
  return {
    source: await sourceKind(),
    fetched: raw.length,
    mapped: rows.length,
    withCover: rows.filter((r) => r.coverUrl).length,
    withMoods: rows.filter((r) => r.moods.length > 0).length,
    variants: liveVariants(),
    sample: rows.slice(0, 8).map((r) => ({
      id: r.id,
      title: r.title,
      authors: r.authors,
      genre: r.genre,
      moods: r.moods,
      rating: r.rating,
      ratingsCount: r.ratingsCount,
      readersCount: r.readersCount,
    })),
  };
}

export async function reseedPage(db: Database, page: number) {
  await requireAdmin();
  const raw = await catalogPage(page);
  const rows = raw.map(toBookRow).filter((r): r is BookRow => r !== null);
  await upsertBooks(db, rows);
  return {
    page,
    fetched: raw.length,
    upserted: rows.length,
    done: raw.length < PAGE_SIZE || page + 1 >= RESEED_PAGES,
  };
}

export async function finalize(db: Database) {
  await requireAdmin();
  return finalizeCatalog(db);
}

/** Books per "Sync book details" call (the admin page loops). */
export const DETAILS_PAGE = 200;
const DETAILS_BATCH = 25;

/**
 * Fill in board context for every book a player can meet (the puzzle pool
 * and the starter sets): series name/position, and a description where
 * one is missing. Writes only those columns. Page-at-a-time by offset.
 */
export async function syncBookDetails(db: Database, offset: number) {
  await requireAdmin();
  const scope = or(
    eq(books.inPool, true),
    inArray(books.id, db.select({ id: setBooks.bookId }).from(setBooks)),
  );
  const [count] = await db
    .select({ n: sql<number>`count(*)` })
    .from(books)
    .where(scope);
  const total = count?.n ?? 0;
  if (!(await hasHardcoverToken()))
    return {
      live: false,
      total,
      processed: 0,
      withSeries: 0,
      filled: 0,
      done: true,
    };
  const page = await db
    .select({ id: books.id, description: books.description })
    .from(books)
    .where(scope)
    .orderBy(asc(books.id))
    .limit(DETAILS_PAGE)
    .offset(offset);
  let withSeries = 0;
  let filled = 0;
  for (let i = 0; i < page.length; i += DETAILS_BATCH) {
    const chunk = page.slice(i, i + DETAILS_BATCH);
    const ids = chunk.map((b) => b.id);
    const rows = await fetchSeriesRows(ids);
    const missing = chunk
      .filter((b) => !b.description?.trim())
      .map((b) => b.id);
    const descriptions = await fetchDescriptions(missing);
    const updates = ids.map((id) => {
      const series = pickSeries(rows.filter((r) => r.book_id === id));
      if (series) withSeries++;
      return db
        .update(books)
        .set({
          seriesName: series?.name ?? null,
          seriesPosition: series?.position ?? null,
        })
        .where(eq(books.id, id));
    });
    for (const d of descriptions) {
      if (!d.description?.trim()) continue;
      filled++;
      updates.push(
        db
          .update(books)
          .set({ description: d.description.trim() })
          .where(sql`${books.id} = ${d.id} AND ${isNull(books.description)}`),
      );
    }
    await db.batch(updates as [(typeof updates)[0], ...typeof updates]);
  }
  const processed = offset + page.length;
  return {
    live: true,
    total,
    processed,
    withSeries,
    filled,
    done: page.length < DETAILS_PAGE || processed >= total,
  };
}

/** Raw handlers, exported so the access test can call every one. */
export const catalogAdminHandlers = {
  stats: (db: Database) => stats(db),
  probe: () => probe(),
  reseedPage: (db: Database) => reseedPage(db, 0),
  finalize: (db: Database) => finalize(db),
  syncBookDetails: (db: Database) => syncBookDetails(db, 0),
};
