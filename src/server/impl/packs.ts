/**
 * Pack server functions: claim today's free pack (and any set-milestone
 * rewards), list unopened packs, open one from a chosen set. Opening rolls
 * on the server (never trust a client roll).
 */

import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { PackKind } from "@/db/schema";
import type { PullOutcome } from "@/lib/cards/finish";
import type { CardData } from "@/lib/cards/types";
import type { HitFloor } from "@/lib/packs/store";
import { books, cards } from "@/db/schema";
import { getSessionUser, requireSessionUser } from "@/lib/auth/session";
import { toCardData } from "@/lib/cards/book-to-card";
import { grantPack, openPack, unopenedPacks } from "@/lib/packs/store";
import { hashSeed, mulberry32 } from "@/lib/puzzle/rng";
import { tomeToday } from "@/lib/puzzle/schedule";
import { grantMilestones, listSetMeta, setInfoFor } from "@/lib/sets/store";

export const PACK_LABEL: Record<PackKind, string> = {
  daily: "Daily pack",
  puzzle: "Puzzle pack",
  first_edition: "First Edition",
  reward: "Bonus pack",
};

export interface PackSummary {
  id: string;
  kind: PackKind;
  label: string;
  ref: string;
  /** Preset for reward packs; null means "pick a set when you open it". */
  setSlug: string | null;
  hitFloor: HitFloor | null;
}

/**
 * Grant today's free pack and any milestone rewards. Signed-in only; no-op
 * otherwise. Runs on every navigation (the header's pack counter).
 */
export async function claimDaily(
  db: Database,
): Promise<{ granted: boolean; unopened: number }> {
  const user = await getSessionUser();
  if (!user) return { granted: false, unopened: 0 };
  const granted = await grantPack(db, user.id, "daily", tomeToday());
  await grantMilestones(db, user.id);
  const list = await unopenedPacks(db, user.id);
  return { granted, unopened: list.length };
}

export interface PacksView {
  packs: Array<PackSummary>;
  sets: Awaited<ReturnType<typeof listSetMeta>>;
}

export async function listPacks(db: Database): Promise<PacksView> {
  const user = await requireSessionUser();
  await grantMilestones(db, user.id);
  const [list, sets] = await Promise.all([
    unopenedPacks(db, user.id),
    listSetMeta(db),
  ]);
  return {
    sets,
    packs: list.map((p) => ({
      id: p.id,
      kind: p.kind,
      label: PACK_LABEL[p.kind],
      ref: p.ref,
      setSlug: p.setSlug,
      hitFloor: p.hitFloor,
    })),
  };
}

export async function cardsFor(
  db: Database,
  userId: string,
  bookIds: Array<number>,
): Promise<Array<CardData>> {
  if (bookIds.length === 0) return [];
  const [rows, owned, placed] = await Promise.all([
    db.select().from(books).where(inArray(books.id, bookIds)),
    db
      .select()
      .from(cards)
      .where(and(eq(cards.userId, userId), inArray(cards.bookId, bookIds))),
    setInfoFor(db, bookIds),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const mine = new Map(owned.map((c) => [c.bookId, c]));
  return bookIds
    .map((id) => byId.get(id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => toCardData(r, mine.get(r.id), placed.get(r.id)));
}

export interface OpenedView {
  id: string;
  kind: PackKind;
  label: string;
  setSlug: string | null;
  setName: string | null;
  fresh: boolean;
  /** In pull order; each card shows the finish it came out at. */
  cards: Array<CardData & { outcome: PullOutcome }>;
}

export async function open(
  db: Database,
  packId: string,
  setSlug: string | null = null,
): Promise<OpenedView> {
  const user = await requireSessionUser();
  // Seed from the pack id + user so a retried open rolls identically.
  const rng = mulberry32(hashSeed(`pack:${packId}:${user.id}`));
  const opened = await openPack(db, user.id, packId, rng, { setSlug });
  if (opened.fresh) await grantMilestones(db, user.id);
  const list = await cardsFor(
    db,
    user.id,
    opened.pulls.map((p) => p.bookId),
  );
  const byId = new Map(list.map((c) => [c.id, c]));
  const meta = (await listSetMeta(db)).find((s) => s.slug === opened.setSlug);
  return {
    id: opened.id,
    kind: opened.kind,
    label: PACK_LABEL[opened.kind],
    setSlug: opened.setSlug,
    setName: meta?.name ?? null,
    fresh: opened.fresh,
    cards: opened.pulls
      .map((p) => {
        const c = byId.get(p.bookId);
        // Show the finish this pull produced (a replay shows the same).
        return c
          ? {
              ...c,
              plate: c.plate ? { ...c.plate, finish: p.finish } : c.plate,
              outcome: p.outcome,
            }
          : null;
      })
      .filter((c): c is NonNullable<typeof c> => c !== null),
  };
}
