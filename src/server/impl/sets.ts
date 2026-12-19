/**
 * Sets: browse the checklists (anyone), progress (signed in), and the admin
 * sync that writes the curated definitions into D1.
 */

import { asc, eq, inArray } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { BookRow } from "@/lib/catalog/hardcover-map";
import type { CardData } from "@/lib/cards/types";
import type { Completion } from "@/lib/sets/progress";
import type { SetMeta, SyncReport } from "@/lib/sets/store";
import { books, cards, setBooks } from "@/db/schema";
import { getSessionUser, requireAdmin } from "@/lib/auth/session";
import { toCardData } from "@/lib/cards/book-to-card";
import { toBookRow } from "@/lib/catalog/hardcover-map";
import { upsertBooks } from "@/lib/catalog/store";
import { SETS } from "@/lib/sets/definitions";
import { completion, toNextMilestone } from "@/lib/sets/progress";
import {
  findInCatalog,
  listSetMeta,
  progressFor,
  syncSets,
} from "@/lib/sets/store";
import {
  MIN_READERS,
  fetchBooksByTitle,
  hasHardcoverToken,
} from "@/server/hardcover";

export interface SetSummary extends SetMeta {
  /** Null when signed out. */
  completion: Completion | null;
}

export async function listSets(db: Database): Promise<Array<SetSummary>> {
  const user = await getSessionUser();
  if (!user)
    return (await listSetMeta(db)).map((m) => ({ ...m, completion: null }));
  return progressFor(db, user.id);
}

export interface SetDetail extends SetMeta {
  completion: Completion | null;
  next: ReturnType<typeof toNextMilestone>;
  signedIn: boolean;
  /** In collector-number order; `owned` cards carry the player's plate. */
  books: Array<{ number: number; owned: boolean; card: CardData }>;
}

export async function getSet(db: Database, slug: string): Promise<SetDetail> {
  const meta = (await listSetMeta(db)).find((m) => m.slug === slug);
  if (!meta) throw new Error("No such set");
  const user = await getSessionUser();
  const rows = await db
    .select({ number: setBooks.number, book: books })
    .from(setBooks)
    .innerJoin(books, eq(books.id, setBooks.bookId))
    .where(eq(setBooks.setSlug, slug))
    .orderBy(asc(setBooks.number));
  const ids = rows.map((r) => r.book.id);
  const mine = new Map<number, typeof cards.$inferSelect>();
  if (user) {
    for (let i = 0; i < ids.length; i += 90) {
      const owned = await db
        .select()
        .from(cards)
        .where(inArray(cards.bookId, ids.slice(i, i + 90)));
      for (const c of owned) if (c.userId === user.id) mine.set(c.bookId, c);
    }
  }
  const c = user
    ? completion(ids, new Map([...mine].map(([id, card]) => [id, card.finish])))
    : null;
  return {
    ...meta,
    completion: c,
    next: c ? toNextMilestone(c) : null,
    signedIn: Boolean(user),
    books: rows.map((r) => ({
      number: r.number,
      owned: mine.has(r.book.id),
      card: toCardData(r.book, mine.get(r.book.id), {
        slug: meta.slug,
        code: meta.code,
        name: meta.name,
        number: r.number,
        total: meta.total,
      }),
    })),
  };
}

/**
 * Admin: write the set definitions. Each book is found in the catalog (by id,
 * else title + author); gap books are looked up on Hardcover by title,
 * matched on the author's surname, and upserted into the catalog first.
 */
export async function syncSetsAdmin(db: Database): Promise<{
  sets: Array<SyncReport>;
  added: Array<string>;
  /** False when there's no Hardcover token (local dev): gaps stay missing. */
  live: boolean;
  /** Hardcover lookups that failed (the books are reported missing). */
  errors: Array<string>;
}> {
  await requireAdmin();
  const live = await hasHardcoverToken();
  const added: Array<string> = [];
  const errors: Array<string> = [];
  const report = await syncSets(db, SETS, async (b) => {
    // Gap books (no id) must be the real work: a well-read row with a cover.
    const found = await findInCatalog(db, b, {
      minReaders: b.id ? 0 : MIN_READERS,
    });
    if (found !== null || !live) return found;
    let raw: Awaited<ReturnType<typeof fetchBooksByTitle>>;
    try {
      raw = await fetchBooksByTitle(b.title, b.author);
    } catch (e) {
      // One bad lookup shouldn't stop the sync: it's reported as missing.
      errors.push(`${b.title}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
    const surname = b.author.split(" ").at(-1)?.toLowerCase() ?? "";
    const row = raw
      .map(toBookRow)
      .filter((r): r is BookRow => r !== null)
      .filter((r) => r.authorsText.toLowerCase().includes(surname))
      .filter((r) => r.readersCount >= MIN_READERS && r.coverUrl)
      .sort((x, y) => y.readersCount - x.readersCount)[0];
    if (!row) return null;
    await upsertBooks(db, [row]);
    added.push(`${row.title} — ${row.authors.join(", ")} (#${row.id})`);
    return row.id;
  });
  return { sets: report, added, live, errors };
}
