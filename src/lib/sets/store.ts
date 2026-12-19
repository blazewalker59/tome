/**
 * Sets in D1: the checklist rows (`sets`, `set_books`), progress per player,
 * and milestone rewards. Definitions live in code (`definitions.ts`); an
 * admin "Sync sets" writes them (resolving gap books on Hardcover first).
 */

import { asc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { Finish } from "@/db/schema";
import type { CardSet } from "@/lib/cards/types";
import type { SetSpec } from "@/lib/sets/definitions";
import type { Completion } from "@/lib/sets/progress";
import { books, cards, setBooks, sets } from "@/db/schema";
import { grantPack } from "@/lib/packs/store";
import { MILESTONE_REWARD, completion } from "@/lib/sets/progress";

export interface SyncReport {
  slug: string;
  books: number;
  missing: Array<string>;
}

/**
 * Write set definitions. `resolve` turns a spec entry into a catalog book id
 * (or null when it can't be found); books already claimed by an earlier set
 * are skipped so the one-set-per-book rule holds.
 */
export async function syncSets(
  db: Database,
  specs: ReadonlyArray<SetSpec>,
  resolve: (b: SetSpec["books"][number]) => Promise<number | null>,
): Promise<Array<SyncReport>> {
  const report: Array<SyncReport> = [];
  const claimed = new Set<number>();
  const plan: Array<{ spec: SetSpec; ids: Array<number> }> = [];
  for (const spec of specs) {
    const ids: Array<number> = [];
    const missing: Array<string> = [];
    for (const b of spec.books) {
      const id = await resolve(b);
      if (id === null) missing.push(`${b.title} — ${b.author}`);
      else if (!claimed.has(id)) {
        claimed.add(id);
        ids.push(id);
      }
    }
    plan.push({ spec, ids });
    report.push({ slug: spec.slug, books: ids.length, missing });
  }
  // Rewrite atomically: clear the checklist rows, upsert sets, insert rows.
  const statements = [
    db.delete(setBooks),
    ...plan.map(({ spec }, position) =>
      db
        .insert(sets)
        .values({
          slug: spec.slug,
          name: spec.name,
          code: spec.code,
          pitch: spec.pitch,
          position,
        })
        .onConflictDoUpdate({
          target: sets.slug,
          set: {
            name: spec.name,
            code: spec.code,
            pitch: spec.pitch,
            position,
          },
        }),
    ),
    ...plan.flatMap(({ spec, ids }) =>
      ids.map((bookId, i) =>
        db
          .insert(setBooks)
          .values({ setSlug: spec.slug, bookId, number: i + 1 }),
      ),
    ),
  ];
  for (let i = 0; i < statements.length; i += 80) {
    const chunk = statements.slice(i, i + 80);
    await db.batch(chunk as [(typeof chunk)[0], ...typeof chunk]);
  }
  return report;
}

/** Find a spec entry in the catalog: by id, else by title + author. */
export async function findInCatalog(
  db: Database,
  b: SetSpec["books"][number],
  options: { minReaders?: number } = {},
): Promise<number | null> {
  if (b.id) {
    const [row] = await db
      .select({ id: books.id })
      .from(books)
      .where(eq(books.id, b.id));
    if (row) return row.id;
  }
  const rows = await db
    .select({
      id: books.id,
      authors: books.authorsText,
      readers: books.readersCount,
      cover: books.coverUrl,
    })
    .from(books)
    .where(sql`lower(${books.title}) like lower(${b.title}) || '%'`);
  const surname = b.author.split(" ").at(-1)?.toLowerCase() ?? "";
  const match = rows
    .filter((r) => r.authors.toLowerCase().includes(surname))
    .filter((r) => r.readers >= (options.minReaders ?? 0) && r.cover)
    .sort((x, y) => y.readers - x.readers)[0];
  return match?.id ?? null;
}

export interface SetMeta {
  slug: string;
  name: string;
  code: string;
  pitch: string;
  total: number;
}

export async function listSetMeta(db: Database): Promise<Array<SetMeta>> {
  const rows = await db
    .select({
      slug: sets.slug,
      name: sets.name,
      code: sets.code,
      pitch: sets.pitch,
      total: sql<number>`(select count(*) from set_books sb where sb.set_slug = ${sets.slug})`,
    })
    .from(sets)
    .orderBy(asc(sets.position));
  return rows;
}

export async function setBookIds(
  db: Database,
  slug: string,
): Promise<Array<number>> {
  return (
    await db
      .select({ id: setBooks.bookId })
      .from(setBooks)
      .where(eq(setBooks.setSlug, slug))
      .orderBy(asc(setBooks.number))
  ).map((r) => r.id);
}

/** Every set's completion for a player. */
export async function progressFor(
  db: Database,
  userId: string,
): Promise<Array<SetMeta & { completion: Completion }>> {
  const [meta, rows, mine] = await Promise.all([
    listSetMeta(db),
    db
      .select({ setSlug: setBooks.setSlug, bookId: setBooks.bookId })
      .from(setBooks),
    db
      .select({ bookId: cards.bookId, finish: cards.finish })
      .from(cards)
      .innerJoin(setBooks, eq(setBooks.bookId, cards.bookId))
      .where(eq(cards.userId, userId)),
  ]);
  const owned = new Map<number, Finish>(mine.map((c) => [c.bookId, c.finish]));
  return meta.map((m) => ({
    ...m,
    completion: completion(
      rows.filter((r) => r.setSlug === m.slug).map((r) => r.bookId),
      owned,
    ),
  }));
}

/**
 * Grant any milestone rewards a player has reached (idempotent: each is a
 * pack keyed reward/<set>:<percent>). Cheap enough to call on every visit.
 */
export async function grantMilestones(
  db: Database,
  userId: string,
): Promise<number> {
  const progress = await progressFor(db, userId);
  let granted = 0;
  for (const p of progress) {
    for (const m of p.completion.reached) {
      if (
        await grantPack(db, userId, "reward", `${p.slug}:${m}`, {
          setSlug: p.slug,
          hitFloor: MILESTONE_REWARD[m].floor,
        })
      )
        granted++;
    }
  }
  return granted;
}

/** Set placement for some books (for card feet and the binder filter). */
export async function setInfoFor(
  db: Database,
  bookIds: ReadonlyArray<number>,
): Promise<Map<number, CardSet>> {
  const out = new Map<number, CardSet>();
  if (bookIds.length === 0) return out;
  const meta = new Map((await listSetMeta(db)).map((m) => [m.slug, m]));
  for (let i = 0; i < bookIds.length; i += 90) {
    const rows = await db
      .select()
      .from(setBooks)
      .where(inArray(setBooks.bookId, bookIds.slice(i, i + 90)));
    for (const r of rows) {
      const m = meta.get(r.setSlug);
      if (m)
        out.set(r.bookId, {
          slug: m.slug,
          code: m.code,
          name: m.name,
          number: r.number,
          total: m.total,
        });
    }
  }
  return out;
}
