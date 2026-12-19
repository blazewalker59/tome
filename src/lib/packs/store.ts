/**
 * Packs are earned, never bought:
 *   daily          one per Tome day, granted when a signed-in player shows up
 *   puzzle         one per Tome day, for finishing the daily puzzle (win OR
 *                  lose: completion is the act being rewarded)
 *   first_edition  once, after a Hardcover import: five of your own books
 *
 * Every grant is keyed (user, kind, ref) under a unique index, so a repeat
 * claim is a no-op however many requests race. Opening rolls the cards on
 * the server, marks the pack opened with a conditional UPDATE, and only the
 * request that won that update inserts the cards.
 */

import { and, asc, eq, isNull, notInArray, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { PackKind } from "@/db/schema";
import type { Rng } from "@/lib/puzzle/rng";
import { books, cards, packs } from "@/db/schema";
import { addCards } from "@/lib/cards/store";
import { PACK_SIZE, samplePack } from "@/lib/cards/pull";

export class PackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PackError";
  }
}

/** Grant a pack; false if this (user, kind, ref) was already granted. */
export async function grantPack(
  db: Database,
  userId: string,
  kind: PackKind,
  ref: string,
  bookIds: Array<number> | null = null,
): Promise<boolean> {
  const r = await db
    .insert(packs)
    .values({ userId, kind, ref, bookIds })
    .onConflictDoNothing();
  return r.meta.changes > 0;
}

export async function unopenedPacks(db: Database, userId: string) {
  return db
    .select({
      id: packs.id,
      kind: packs.kind,
      ref: packs.ref,
      createdAt: packs.createdAt,
    })
    .from(packs)
    .where(and(eq(packs.userId, userId), isNull(packs.openedAt)))
    .orderBy(asc(packs.createdAt));
}

export interface OpenedPack {
  id: string;
  kind: PackKind;
  bookIds: Array<number>;
  /** False when this call found the pack already opened (a replay). */
  fresh: boolean;
}

export async function openPack(
  db: Database,
  userId: string,
  packId: string,
  rng: Rng,
  now: Date = new Date(),
): Promise<OpenedPack> {
  const [pack] = await db
    .select()
    .from(packs)
    .where(and(eq(packs.id, packId), eq(packs.userId, userId)));
  if (!pack) throw new PackError("No such pack");
  if (pack.openedAt) {
    return {
      id: pack.id,
      kind: pack.kind,
      bookIds: pack.bookIds ?? [],
      fresh: false,
    };
  }

  let bookIds = pack.bookIds;
  if (!bookIds) {
    const owned = db
      .select({ id: cards.bookId })
      .from(cards)
      .where(eq(cards.userId, userId));
    const candidates = await db
      .select({ id: books.id, rarity: books.rarity })
      .from(books)
      .where(and(eq(books.inPool, true), notInArray(books.id, owned)));
    bookIds = samplePack(candidates, rng, PACK_SIZE);
  }

  const claimed = await db
    .update(packs)
    .set({ openedAt: now, bookIds })
    .where(and(eq(packs.id, packId), isNull(packs.openedAt)));
  if (claimed.meta.changes === 0) {
    // Lost a race with another open of the same pack: return what it rolled.
    const [again] = await db.select().from(packs).where(eq(packs.id, packId));
    return {
      id: packId,
      kind: pack.kind,
      bookIds: again?.bookIds ?? [],
      fresh: false,
    };
  }
  if (pack.kind !== "first_edition") {
    await addCards(
      db,
      userId,
      bookIds.map((bookId) => ({
        bookId,
        state: "proof" as const,
        source: "pack" as const,
        sourceRef: packId,
      })),
      { upgrade: false },
    );
  }
  return { id: packId, kind: pack.kind, bookIds, fresh: true };
}

export async function countUnopened(
  db: Database,
  userId: string,
): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(packs)
    .where(and(eq(packs.userId, userId), isNull(packs.openedAt)));
  return row?.n ?? 0;
}
