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
import type { EnglishEdition, QualityFlag } from "@/lib/catalog/quality";
import { books, dailyPuzzles, setBooks } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { toBookRow } from "@/lib/catalog/hardcover-map";
import { finalizeCatalog, upsertBooks } from "@/lib/catalog/store";
import { modeForDate, tomeToday } from "@/lib/puzzle/schedule";
import { RESEED_PAGES, catalogPage, sourceKind } from "@/server/catalog-source";
import {
  coverEditionId,
  curate,
  hasNonLatin,
  looksForeignTitle,
  qualityFlags,
} from "@/lib/catalog/quality";
import { pickSeries } from "@/lib/catalog/series";
import {
  PAGE_SIZE,
  editionCover,
  fetchDescriptions,
  fetchEditionLanguages,
  fetchEnglishEditions,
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
export const DETAILS_PAGE = 100;
const DETAILS_BATCH = 25;

export interface CurationChange {
  id: number;
  title: string;
  newTitle?: string;
  coverUrl: string | null;
  newCoverUrl?: string;
  /** The English edition the change came from (for review). */
  edition: string;
  reasons: Array<string>;
}

/**
 * Board context and catalog quality for every book a player can meet (the
 * puzzle pool and the starter sets), one page per call:
 *   - series name/position, and a description where one is missing
 *   - the most-read English edition: its title replaces a translated or
 *     original-script title, its cover replaces a foreign edition's
 *     (decisions in src/lib/catalog/quality.ts)
 * `dryRun` fetches and decides but writes nothing (review the changes).
 */
export async function syncBookDetails(
  db: Database,
  offset: number,
  dryRun = false,
) {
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
  const empty = {
    total,
    processed: 0,
    withSeries: 0,
    filled: 0,
    changes: [],
    dropped: [],
  };
  if (!(await hasHardcoverToken()))
    return { ...empty, live: false, done: true, dryRun };
  const page = await db
    .select({
      id: books.id,
      title: books.title,
      coverUrl: books.coverUrl,
      description: books.description,
      inPool: books.inPool,
    })
    .from(books)
    .where(scope)
    .orderBy(asc(books.id))
    .limit(DETAILS_PAGE)
    .offset(offset);
  let withSeries = 0;
  let filled = 0;
  const changes: Array<CurationChange> = [];
  const dropped: Array<string> = [];
  const now = new Date();
  for (let i = 0; i < page.length; i += DETAILS_BATCH) {
    const chunk = page.slice(i, i + DETAILS_BATCH);
    const ids = chunk.map((b) => b.id);
    const editions = await fetchEnglishEditions(ids);
    const coverEditions = chunk
      .map((b) => coverEditionId(b.coverUrl))
      .filter((x): x is number => x !== null);
    const languages = await fetchEditionLanguages(coverEditions);
    const updates = [];
    for (const b of chunk) {
      const e = editions.find((x) => x.book_id === b.id);
      const english: EnglishEdition | null = e
        ? {
            id: e.id,
            title: e.title ?? "",
            usersCount: e.users_count ?? 0,
            coverUrl: editionCover(e),
          }
        : null;
      const coverEd = coverEditionId(b.coverUrl);
      const fix = curate(
        b,
        english,
        coverEd === null ? null : (languages.get(coverEd) ?? null),
      );
      if (fix.title || fix.coverUrl)
        changes.push({
          id: b.id,
          title: b.title,
          coverUrl: b.coverUrl,
          ...(fix.title ? { newTitle: fix.title } : {}),
          ...(fix.coverUrl ? { newCoverUrl: fix.coverUrl } : {}),
          edition: english ? `#${english.id} "${english.title}"` : "none",
          reasons: fix.reasons,
        });
      // A foreign-titled record with no usable English edition can't be
      // shown in English: it leaves the puzzle pool (sets are curated).
      // Only when Hardcover has no English edition at all: a foreign
      // title that IS the English title ("Les Misérables") stays.
      const unfixable =
        !fix.title &&
        english === null &&
        (hasNonLatin(b.title) || looksForeignTitle(b.title));
      if (unfixable && b.inPool) {
        dropped.push(`#${b.id} ${b.title}`);
        if (!dryRun)
          updates.push(
            db.update(books).set({ inPool: false }).where(eq(books.id, b.id)),
          );
      }
      if (dryRun) continue;
      updates.push(
        db
          .update(books)
          .set({
            englishEditionId: english?.id ?? null,
            detailsSyncedAt: now,
            ...(fix.title ? { title: fix.title } : {}),
            ...(fix.coverUrl ? { coverUrl: fix.coverUrl } : {}),
            ...(fix.title || fix.coverUrl ? { curatedAt: now } : {}),
          })
          .where(eq(books.id, b.id)),
      );
    }
    if (!dryRun) {
      const rows = await fetchSeriesRows(ids);
      for (const id of ids) {
        const series = pickSeries(rows.filter((r) => r.book_id === id));
        if (series) withSeries++;
        updates.push(
          db
            .update(books)
            .set({
              seriesName: series?.name ?? null,
              seriesPosition: series?.position ?? null,
            })
            .where(eq(books.id, id)),
        );
      }
      const missing = chunk
        .filter((b) => !b.description?.trim())
        .map((b) => b.id);
      for (const d of await fetchDescriptions(missing)) {
        if (!d.description?.trim()) continue;
        filled++;
        updates.push(
          db
            .update(books)
            .set({ description: d.description.trim() })
            .where(sql`${books.id} = ${d.id} AND ${isNull(books.description)}`),
        );
      }
      if (updates.length > 0)
        await db.batch(updates as [(typeof updates)[0], ...typeof updates]);
    }
  }
  const processed = offset + page.length;
  return {
    live: true,
    dryRun,
    total,
    processed,
    withSeries,
    filled,
    changes,
    dropped,
    done: page.length < DETAILS_PAGE || processed >= total,
  };
}

/** Quality flags across the pool and the sets (admin report). */
export async function qualityReport(db: Database) {
  await requireAdmin();
  const rows = await db
    .select({
      id: books.id,
      title: books.title,
      description: books.description,
      coverUrl: books.coverUrl,
      inPool: books.inPool,
      synced: books.detailsSyncedAt,
      english: books.englishEditionId,
    })
    .from(books)
    .where(
      or(
        eq(books.inPool, true),
        inArray(books.id, db.select({ id: setBooks.bookId }).from(setBooks)),
      ),
    );
  const counts: Partial<Record<QualityFlag, number>> = {};
  const flagged: Array<{
    id: number;
    title: string;
    flags: Array<QualityFlag>;
  }> = [];
  for (const r of rows) {
    const flags = qualityFlags({
      title: r.title,
      description: r.description,
      coverUrl: r.coverUrl,
      foreignEdition: r.synced !== null && r.english === null,
    });
    for (const f of flags) counts[f] = (counts[f] ?? 0) + 1;
    if (flags.length) flagged.push({ id: r.id, title: r.title, flags });
  }
  return { checked: rows.length, counts, flagged };
}

/** Raw handlers, exported so the access test can call every one. */
export const catalogAdminHandlers = {
  stats: (db: Database) => stats(db),
  probe: () => probe(),
  reseedPage: (db: Database) => reseedPage(db, 0),
  finalize: (db: Database) => finalize(db),
  syncBookDetails: (db: Database) => syncBookDetails(db, 0),
  qualityReport: (db: Database) => qualityReport(db),
};
