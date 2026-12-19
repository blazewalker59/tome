/**
 * Packs are earned, never bought:
 *   daily          one per Tome day, granted when a signed-in player shows up
 *   puzzle         one per Tome day, for finishing the daily puzzle (win OR
 *                  lose: completion is the act being rewarded)
 *   reward         set milestones (25/50/75/100%), with a better hit
 *   first_edition  once, after a Hardcover import: five of your own books
 *
 * Daily and puzzle packs are opened from a set the player picks; reward packs
 * come with their set. Every grant is keyed (user, kind, ref) under a unique
 * index, so a repeat claim is a no-op however many requests race. Opening
 * rolls on the server, marks the pack opened with a conditional UPDATE, and
 * only the request that won that update writes the cards.
 */

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { Finish, PackKind } from "@/db/schema";
import type { Rng } from "@/lib/puzzle/rng";
import type { PullOutcome } from "@/lib/cards/finish";
import { cards, packs, setBooks, sets } from "@/db/schema";
import {
  FINISH_RANK,
  HIT_ODDS,
  applyDuplicate,
  rollFinish,
} from "@/lib/cards/finish";
import { rollPack } from "@/lib/cards/pull";

export class PackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PackError";
  }
}

export type HitFloor = "foil" | "holo" | "mythic";

export interface PackPull {
  bookId: number;
  finish: Finish;
  outcome: PullOutcome;
}

/** Grant a pack; false if this (user, kind, ref) was already granted. */
export async function grantPack(
  db: Database,
  userId: string,
  kind: PackKind,
  ref: string,
  options: {
    bookIds?: Array<number> | null;
    setSlug?: string | null;
    hitFloor?: HitFloor | null;
  } = {},
): Promise<boolean> {
  const r = await db
    .insert(packs)
    .values({
      userId,
      kind,
      ref,
      bookIds: options.bookIds ?? null,
      setSlug: options.setSlug ?? null,
      hitFloor: options.hitFloor ?? null,
    })
    .onConflictDoNothing();
  return r.meta.changes > 0;
}

export async function unopenedPacks(db: Database, userId: string) {
  return db
    .select({
      id: packs.id,
      kind: packs.kind,
      ref: packs.ref,
      setSlug: packs.setSlug,
      hitFloor: packs.hitFloor,
      createdAt: packs.createdAt,
    })
    .from(packs)
    .where(and(eq(packs.userId, userId), isNull(packs.openedAt)))
    .orderBy(asc(packs.createdAt));
}

export interface OpenedPack {
  id: string;
  kind: PackKind;
  setSlug: string | null;
  pulls: Array<PackPull>;
  /** False when this call found the pack already opened (a replay). */
  fresh: boolean;
}

/** Finishes you hold for some books (for duplicate handling). */
async function ownedCopies(
  db: Database,
  userId: string,
  bookIds: ReadonlyArray<number>,
) {
  const out = new Map<number, { finish: Finish; polish: number }>();
  for (let i = 0; i < bookIds.length; i += 90) {
    const rows = await db
      .select({
        bookId: cards.bookId,
        finish: cards.finish,
        polish: cards.polish,
      })
      .from(cards)
      .where(
        and(
          eq(cards.userId, userId),
          inArray(cards.bookId, bookIds.slice(i, i + 90)),
        ),
      );
    for (const r of rows)
      out.set(r.bookId, { finish: r.finish, polish: r.polish });
  }
  return out;
}

export async function openPack(
  db: Database,
  userId: string,
  packId: string,
  rng: Rng,
  options: { setSlug?: string | null } = {},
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
      setSlug: pack.setSlug,
      pulls: pack.pulls ?? [],
      fresh: false,
    };
  }

  let setSlug: string | null = pack.setSlug;
  let pulls: Array<PackPull>;

  if (pack.kind === "first_edition") {
    // Five of your own imported books (their cards already exist), each
    // pressed at Foil or better: a welcome, and only ever an upgrade.
    const ids = pack.bookIds ?? [];
    const owned = await ownedCopies(db, userId, ids);
    pulls = ids.map((bookId) => {
      const rolled = rollFinish(rng, HIT_ODDS);
      const mine = owned.get(bookId)?.finish ?? "standard";
      const finish = FINISH_RANK[rolled] > FINISH_RANK[mine] ? rolled : mine;
      return { bookId, finish, outcome: "new" as const };
    });
  } else {
    setSlug = pack.setSlug ?? options.setSlug ?? null;
    if (!setSlug) throw new PackError("Pick a set to open this pack from");
    const [set] = await db.select().from(sets).where(eq(sets.slug, setSlug));
    if (!set) throw new PackError("No such set");
    const ids = (
      await db
        .select({ id: setBooks.bookId })
        .from(setBooks)
        .where(eq(setBooks.setSlug, setSlug))
    ).map((r) => r.id);
    if (ids.length === 0) throw new PackError("That set has no books yet");
    const owned = await ownedCopies(db, userId, ids);
    pulls = rollPack({
      bookIds: ids,
      owned: new Set(owned.keys()),
      rng,
      floor: pack.hitFloor ?? "foil",
    }).map((p) => {
      const copy = owned.get(p.bookId);
      if (!copy) return { ...p, outcome: "new" as const };
      const next = applyDuplicate(copy, p.finish);
      return { bookId: p.bookId, finish: next.finish, outcome: next.outcome };
    });
  }

  const claimed = await db
    .update(packs)
    .set({
      openedAt: now,
      setSlug,
      bookIds: pulls.map((p) => p.bookId),
      pulls,
    })
    .where(and(eq(packs.id, packId), isNull(packs.openedAt)));
  if (claimed.meta.changes === 0) {
    // Lost a race with another open of the same pack: return what it rolled.
    const [again] = await db.select().from(packs).where(eq(packs.id, packId));
    return {
      id: packId,
      kind: pack.kind,
      setSlug: again?.setSlug ?? setSlug,
      pulls: again?.pulls ?? [],
      fresh: false,
    };
  }

  await applyPulls(db, userId, packId, pack.kind, pulls);
  return { id: packId, kind: pack.kind, setSlug, pulls, fresh: true };
}

/** Write a pack's results: new cards, upgraded/polished copies. */
async function applyPulls(
  db: Database,
  userId: string,
  packId: string,
  kind: PackKind,
  pulls: ReadonlyArray<PackPull>,
) {
  const owned = await ownedCopies(
    db,
    userId,
    pulls.map((p) => p.bookId),
  );
  const writes = pulls.map((p) => {
    const copy = owned.get(p.bookId);
    if (!copy) {
      return db
        .insert(cards)
        .values({
          userId,
          bookId: p.bookId,
          state: "proof",
          source: "pack",
          sourceRef: packId,
          finish: p.finish,
        })
        .onConflictDoNothing();
    }
    // Duplicate (or a first-edition press): the outcome already holds the
    // resulting finish; polish counts up only on a "polished" outcome.
    return db
      .update(cards)
      .set({
        finish: p.finish,
        polish:
          p.outcome === "polished" && kind !== "first_edition"
            ? sql`${cards.polish} + 1`
            : 0,
        updatedAt: new Date(),
      })
      .where(and(eq(cards.userId, userId), eq(cards.bookId, p.bookId)));
  });
  if (writes.length > 0)
    await db.batch(writes as [(typeof writes)[0], ...typeof writes]);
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
