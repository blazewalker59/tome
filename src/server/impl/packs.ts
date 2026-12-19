/**
 * Pack server functions: claim today's free pack, list unopened packs, open
 * one. Opening rolls on the server (never trust a client roll).
 */

import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { PackKind } from "@/db/schema";
import type { CardData } from "@/lib/cards/types";
import { books, cards } from "@/db/schema";
import { getSessionUser, requireSessionUser } from "@/lib/auth/session";
import { toCardData } from "@/lib/cards/book-to-card";
import { grantPack, openPack, unopenedPacks } from "@/lib/packs/store";
import { hashSeed, mulberry32 } from "@/lib/puzzle/rng";
import { tomeToday } from "@/lib/puzzle/schedule";

export const PACK_LABEL: Record<PackKind, string> = {
  daily: "Daily pack",
  puzzle: "Puzzle pack",
  first_edition: "First Edition",
};

export interface PackSummary {
  id: string;
  kind: PackKind;
  label: string;
  ref: string;
}

/** Grant today's free pack if not yet granted. Signed-in only; no-op otherwise. */
export async function claimDaily(
  db: Database,
): Promise<{ granted: boolean; unopened: number }> {
  const user = await getSessionUser();
  if (!user) return { granted: false, unopened: 0 };
  const granted = await grantPack(db, user.id, "daily", tomeToday());
  const list = await unopenedPacks(db, user.id);
  return { granted, unopened: list.length };
}

export async function listPacks(db: Database): Promise<Array<PackSummary>> {
  const user = await requireSessionUser();
  const list = await unopenedPacks(db, user.id);
  return list.map((p) => ({
    id: p.id,
    kind: p.kind,
    label: PACK_LABEL[p.kind],
    ref: p.ref,
  }));
}

export async function cardsFor(
  db: Database,
  userId: string,
  bookIds: Array<number>,
): Promise<Array<CardData>> {
  if (bookIds.length === 0) return [];
  const [rows, owned] = await Promise.all([
    db.select().from(books).where(inArray(books.id, bookIds)),
    db
      .select()
      .from(cards)
      .where(and(eq(cards.userId, userId), inArray(cards.bookId, bookIds))),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const mine = new Map(owned.map((c) => [c.bookId, c]));
  return bookIds
    .map((id) => byId.get(id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => toCardData(r, mine.get(r.id)));
}

export async function open(db: Database, packId: string) {
  const user = await requireSessionUser();
  // Seed from the pack id + user so a retried open rolls identically.
  const rng = mulberry32(hashSeed(`pack:${packId}:${user.id}`));
  const opened = await openPack(db, user.id, packId, rng);
  return {
    id: opened.id,
    kind: opened.kind,
    label: PACK_LABEL[opened.kind],
    fresh: opened.fresh,
    cards: await cardsFor(db, user.id, opened.bookIds),
  };
}
