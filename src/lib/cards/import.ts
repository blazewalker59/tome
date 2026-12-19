/**
 * Hardcover library import: the one way a reader's history enters Tome.
 *
 *   Read (3)              → bound card, pre-Tome, dated by the latest
 *                           finished read (or last_read_date), rated with
 *                           the reader's Hardcover rating
 *   Currently Reading (2) → reading card
 *   Want to Read (1)      → proof (unread) card
 *
 * Then a First Edition pack: five of the reader's own bound books, rarest
 * (fewest Hardcover readers) first, opened with the normal reveal.
 *
 * `planImport` is pure; `runImport` writes. Re-importing only moves cards
 * forward (want → reading → read), never back, and never duplicates.
 */

import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { CardState } from "@/db/schema";
import type { BookRow, HardcoverUserBook } from "@/lib/catalog/hardcover-map";
import type { NewCard } from "@/lib/cards/store";
import { users } from "@/db/schema";
import { toBookRow } from "@/lib/catalog/hardcover-map";
import { rarityLookup, upsertBooks } from "@/lib/catalog/store";
import { addCards } from "@/lib/cards/store";
import { grantPack } from "@/lib/packs/store";

export const FIRST_EDITION_SIZE = 5;
/** Hard cap on one import (Hardcover pages of 100). */
export const MAX_IMPORT = 2000;

const STATUS_STATE: Record<number, CardState> = {
  1: "proof",
  2: "reading",
  3: "bound",
};

function parseDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s.length === 10 ? `${s}T12:00:00Z` : s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseRating(r: number | string | null | undefined): number | null {
  const n = typeof r === "string" ? Number.parseFloat(r) : r;
  if (n === null || n === undefined || !Number.isFinite(n) || n <= 0)
    return null;
  return Math.min(5, Math.max(0.5, Math.round(n * 2) / 2));
}

export interface ImportPlan {
  rows: Array<BookRow>;
  cards: Array<NewCard>;
  skipped: number;
}

export function planImport(
  userBooks: ReadonlyArray<HardcoverUserBook>,
  username: string,
): ImportPlan {
  const rows = new Map<number, BookRow>();
  const planned = new Map<number, NewCard>();
  let skipped = 0;
  for (const ub of userBooks) {
    const state = STATUS_STATE[ub.status_id];
    const row = ub.book ? toBookRow(ub.book) : null;
    if (!state || !row) {
      skipped++;
      continue;
    }
    rows.set(row.id, row);
    const read = ub.user_book_reads?.[0];
    const card: NewCard = {
      bookId: row.id,
      state,
      source: "import",
      sourceRef: username,
      startedAt: state === "reading" ? parseDate(read?.started_at) : null,
      boundAt:
        state === "bound"
          ? (parseDate(read?.finished_at) ?? parseDate(ub.last_read_date))
          : null,
      preTome: state === "bound",
      rating: state === "bound" ? parseRating(ub.rating) : null,
    };
    // Hardcover can list a work twice (two editions): keep the furthest state.
    const prev = planned.get(row.id);
    const rank = { proof: 0, reading: 1, bound: 2 };
    if (!prev || rank[card.state] > rank[prev.state]) planned.set(row.id, card);
  }
  return { rows: [...rows.values()], cards: [...planned.values()], skipped };
}

/** Rarest bound books first; ties broken by the reader's rating, then id. */
export function pickFirstEdition(plan: ImportPlan): Array<number> {
  const byId = new Map(plan.rows.map((r) => [r.id, r]));
  return plan.cards
    .filter((c) => c.state === "bound" && byId.get(c.bookId)?.coverUrl)
    .sort(
      (a, b) =>
        byId.get(a.bookId)!.readersCount - byId.get(b.bookId)!.readersCount ||
        (b.rating ?? 0) - (a.rating ?? 0) ||
        a.bookId - b.bookId,
    )
    .slice(0, FIRST_EDITION_SIZE)
    .map((c) => c.bookId);
}

export interface ImportSummary {
  username: string;
  read: number;
  reading: number;
  wantToRead: number;
  newCards: number;
  skipped: number;
  firstEditionPack: boolean;
}

export async function runImport(
  db: Database,
  userId: string,
  username: string,
  userBooks: ReadonlyArray<HardcoverUserBook>,
): Promise<ImportSummary> {
  const plan = planImport(userBooks.slice(0, MAX_IMPORT), username);
  await upsertBooks(db, plan.rows, { rarity: await rarityLookup(db) });
  const created = await addCards(db, userId, plan.cards, { upgrade: true });
  const firstEdition = pickFirstEdition(plan);
  const firstEditionPack =
    firstEdition.length > 0 &&
    (await grantPack(db, userId, "first_edition", "import", firstEdition));
  await db
    .update(users)
    .set({ hardcoverUsername: username, importedAt: new Date() })
    .where(eq(users.id, userId));
  const count = (s: CardState) =>
    plan.cards.filter((c) => c.state === s).length;
  return {
    username,
    read: count("bound"),
    reading: count("reading"),
    wantToRead: count("proof"),
    newCards: created.length,
    skipped: plan.skipped,
    firstEditionPack,
  };
}
