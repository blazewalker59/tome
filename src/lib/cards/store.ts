/**
 * Cards: a user's copies of books, and the transitions between states.
 *
 *   proof (unread) ──start──▶ reading ──finish──▶ bound (read)
 *      │  ◀──set aside──┘                           ▲
 *      └────────────── "I've read it" ──────────────┘ (pre-Tome)
 *
 * Bound is permanent: re-rating is allowed, un-reading is not. The first
 * binding of a (user, book) assigns the next reader number for that book.
 *
 * Reader numbers are assigned with two statements in one D1 batch (atomic,
 * and D1 serialises batches): bump the book's counter only if this card
 * still needs a number, then copy the counter onto the card under the same
 * condition. Concurrent binds of the same book therefore get consecutive,
 * unique numbers with no gaps, and a card can never get two. The model test
 * (`src/__tests__/model/cards-packs.tear.ts`) races exactly this.
 */

import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { CardSource, CardState } from "@/db/schema";
import { cards } from "@/db/schema";

export const STATE_RANK: Record<CardState, number> = {
  proof: 0,
  reading: 1,
  bound: 2,
};

export interface NewCard {
  bookId: number;
  state: CardState;
  source: CardSource;
  sourceRef?: string | null;
  startedAt?: Date | null;
  boundAt?: Date | null;
  preTome?: boolean;
  rating?: number | null;
}

export class CardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CardError";
  }
}

/** Give a bound card its reader number, if it doesn't have one yet. */
export async function assignReaderNumbers(
  db: Database,
  userId: string,
  bookIds: ReadonlyArray<number>,
): Promise<void> {
  const d1 = db.$client;
  const statements = bookIds.flatMap((bookId) => [
    d1
      .prepare(
        `INSERT INTO book_readers (book_id, count)
         SELECT ?1, 1 WHERE EXISTS (
           SELECT 1 FROM cards WHERE user_id = ?2 AND book_id = ?1
             AND state = 'bound' AND reader_number IS NULL)
         ON CONFLICT(book_id) DO UPDATE SET count = count + 1`,
      )
      .bind(bookId, userId),
    d1
      .prepare(
        `UPDATE cards SET reader_number =
           (SELECT count FROM book_readers WHERE book_id = ?1)
         WHERE user_id = ?2 AND book_id = ?1
           AND state = 'bound' AND reader_number IS NULL`,
      )
      .bind(bookId, userId),
  ]);
  // Two statements per card; stay well inside D1's batch limits.
  for (let i = 0; i < statements.length; i += 100) {
    await d1.batch(statements.slice(i, i + 100));
  }
}

/**
 * Add cards, never downgrading: a book already held is only moved FORWARD
 * (proof → reading → bound) when `upgrade` is set (imports), and left alone
 * otherwise (packs, puzzle saves). Returns the book ids newly created.
 */
export async function addCards(
  db: Database,
  userId: string,
  entries: ReadonlyArray<NewCard>,
  options: { upgrade: boolean },
): Promise<Array<number>> {
  if (entries.length === 0) return [];
  const ids = [...new Set(entries.map((e) => e.bookId))];
  const existing = new Map<number, CardState>();
  for (let i = 0; i < ids.length; i += 90) {
    const rows = await db
      .select({ bookId: cards.bookId, state: cards.state })
      .from(cards)
      .where(
        and(
          eq(cards.userId, userId),
          inArray(cards.bookId, ids.slice(i, i + 90)),
        ),
      );
    for (const r of rows) existing.set(r.bookId, r.state);
  }

  const created: Array<number> = [];
  const writes = [];
  const toNumber: Array<number> = [];
  const seen = new Set<number>();
  for (const e of entries) {
    if (seen.has(e.bookId)) continue;
    seen.add(e.bookId);
    const prev = existing.get(e.bookId);
    if (prev === undefined) {
      created.push(e.bookId);
      writes.push(
        db
          .insert(cards)
          .values({
            userId,
            bookId: e.bookId,
            state: e.state,
            source: e.source,
            sourceRef: e.sourceRef ?? null,
            startedAt: e.startedAt ?? null,
            boundAt: e.state === "bound" ? (e.boundAt ?? null) : null,
            preTome: e.state === "bound" ? (e.preTome ?? false) : false,
            rating: e.rating ?? null,
          })
          .onConflictDoNothing(),
      );
    } else if (options.upgrade && STATE_RANK[e.state] > STATE_RANK[prev]) {
      writes.push(
        db
          .update(cards)
          .set({
            state: e.state,
            startedAt: e.startedAt ?? null,
            boundAt: e.state === "bound" ? (e.boundAt ?? null) : null,
            preTome: e.state === "bound" ? (e.preTome ?? false) : false,
            rating: e.rating ?? null,
            updatedAt: new Date(),
          })
          .where(and(eq(cards.userId, userId), eq(cards.bookId, e.bookId))),
      );
    } else {
      continue;
    }
    if (e.state === "bound") toNumber.push(e.bookId);
  }
  for (let i = 0; i < writes.length; i += 50) {
    const chunk = writes.slice(i, i + 50);
    if (chunk.length > 0)
      await db.batch(chunk as [(typeof chunk)[0], ...typeof chunk]);
  }
  await assignReaderNumbers(db, userId, toNumber);
  return created;
}

export type CardAction =
  | { type: "start" }
  | { type: "setAside" }
  | { type: "finish"; rating: number | null }
  | { type: "readBefore"; rating: number | null }
  | { type: "rate"; rating: number | null };

export function validRating(r: unknown): number | null {
  if (r === null || r === undefined) return null;
  if (typeof r !== "number" || !Number.isFinite(r))
    throw new CardError("Bad rating");
  const half = Math.round(r * 2) / 2;
  if (half < 0.5 || half > 5) throw new CardError("Ratings are 0.5–5");
  return half;
}

/**
 * Apply one transition. Guards live in the WHERE clause, so a stale or
 * repeated request is a no-op rather than a corruption.
 */
export async function applyCardAction(
  db: Database,
  userId: string,
  bookId: number,
  action: CardAction,
  now: Date = new Date(),
): Promise<boolean> {
  const mine = and(eq(cards.userId, userId), eq(cards.bookId, bookId));
  let changes = 0;
  switch (action.type) {
    case "start": {
      const r = await db
        .update(cards)
        .set({ state: "reading", startedAt: now, updatedAt: now })
        .where(and(mine, eq(cards.state, "proof")));
      changes = r.meta.changes;
      break;
    }
    case "setAside": {
      const r = await db
        .update(cards)
        .set({ state: "proof", startedAt: null, updatedAt: now })
        .where(and(mine, eq(cards.state, "reading")));
      changes = r.meta.changes;
      break;
    }
    case "finish":
    case "readBefore": {
      const r = await db
        .update(cards)
        .set({
          state: "bound",
          boundAt: action.type === "finish" ? now : null,
          preTome: action.type === "readBefore",
          rating: validRating(action.rating),
          updatedAt: now,
        })
        .where(and(mine, sql`${cards.state} <> 'bound'`));
      changes = r.meta.changes;
      if (changes > 0) await assignReaderNumbers(db, userId, [bookId]);
      break;
    }
    case "rate": {
      const r = await db
        .update(cards)
        .set({ rating: validRating(action.rating), updatedAt: now })
        .where(and(mine, eq(cards.state, "bound")));
      changes = r.meta.changes;
      break;
    }
  }
  return changes > 0;
}
