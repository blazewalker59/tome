/**
 * Admin DEMO MODE: lets the owner run the whole flow again and again while we
 * iterate. Gated server-side by `requireAdmin()` (the ADMIN_EMAILS allowlist;
 * no address is hard-coded), and every write touches ONLY the caller's own
 * rows, so it can never change anyone else's progress or the shared daily
 * puzzle. Demo puzzles are generated on the fly and never stored; demo pack
 * grants use `demo:` refs so they never collide with real daily grants.
 *
 * Capabilities:
 *   state      what the demo panel shows
 *   reset      wipe my cards / packs / puzzle plays / onboarding (or all)
 *   grantPack  give myself a daily or puzzle pack, as often as I like
 *   (replaying any date/mode goes through the daily fns' `demo` param, which
 *    calls requireAdmin() itself)
 */

import { and, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { ResetScope } from "@/server/demo-scopes";
import { books, cards, dailyPlays, packs, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { grantPack } from "@/lib/packs/store";
import {
  MODE_LABEL,
  WEEKLY_ROTATION,
  modeForDate,
  tomeToday,
} from "@/lib/puzzle/schedule";

export async function state(db: Database) {
  const user = await requireAdmin();
  const counts = await db
    .select({ state: cards.state, n: sql<number>`count(*)` })
    .from(cards)
    .where(eq(cards.userId, user.id))
    .groupBy(cards.state);
  const [packRow] = await db
    .select({ n: sql<number>`count(*)` })
    .from(packs)
    .where(and(eq(packs.userId, user.id), isNull(packs.openedAt)));
  const [plays] = await db
    .select({ n: sql<number>`count(*)` })
    .from(dailyPlays)
    .where(eq(dailyPlays.userId, user.id));
  const [me] = await db
    .select({ hc: users.hardcoverUsername, at: users.importedAt })
    .from(users)
    .where(eq(users.id, user.id));
  const [catalog] = await db
    .select({ n: sql<number>`count(*)` })
    .from(books)
    .where(eq(books.inPool, true));
  const today = tomeToday();
  return {
    today,
    todayMode: modeForDate(today),
    modes: WEEKLY_ROTATION.map((m) => ({ mode: m, label: MODE_LABEL[m] })),
    cards: Object.fromEntries(counts.map((c) => [c.state, c.n])) as Record<
      string,
      number
    >,
    unopenedPacks: packRow?.n ?? 0,
    plays: plays?.n ?? 0,
    hardcoverUsername: me?.hc ?? null,
    imported: Boolean(me?.at),
    pool: catalog?.n ?? 0,
  };
}

export async function reset(db: Database, scope: ResetScope) {
  const user = await requireAdmin();
  const mine = eq(cards.userId, user.id);
  const wipeCards = scope === "everything" || scope === "cards";
  const wipePacks = scope === "everything" || scope === "packs";
  const wipePlays = scope === "everything" || scope === "puzzle";
  const wipeOnboarding = scope === "everything" || scope === "onboarding";
  if (wipeCards || wipeOnboarding) {
    // Give back reader numbers where mine was the latest issued, so repeated
    // demos don't inflate "Reader #N" for books nobody else has read.
    const sourceFilter = wipeCards ? "" : "AND c.source = 'import'";
    await db.$client
      .prepare(
        `UPDATE book_readers SET count = count - 1
         WHERE book_id IN (
           SELECT c.book_id FROM cards c
           WHERE c.user_id = ?1 AND c.reader_number = book_readers.count ${sourceFilter})`,
      )
      .bind(user.id)
      .run();
  }
  if (wipeCards) await db.delete(cards).where(mine);
  if (wipePacks) await db.delete(packs).where(eq(packs.userId, user.id));
  if (wipePlays)
    await db.delete(dailyPlays).where(eq(dailyPlays.userId, user.id));
  if (wipeOnboarding) {
    // Re-running onboarding means the import's cards and its First Edition
    // pack go too, so the next import starts clean.
    await db.delete(cards).where(and(mine, eq(cards.source, "import")));
    await db
      .delete(packs)
      .where(and(eq(packs.userId, user.id), eq(packs.kind, "first_edition")));
    await db
      .update(users)
      .set({ hardcoverUsername: null, importedAt: null })
      .where(eq(users.id, user.id));
  }
  return state(db);
}

export async function grant(db: Database, kind: "daily" | "puzzle") {
  const user = await requireAdmin();
  await grantPack(db, user.id, kind, `demo:${kind}:${crypto.randomUUID()}`);
  return state(db);
}

/** Raw handlers, exported so the access test can call every one. */
export const demoHandlers = {
  state: (db: Database) => state(db),
  reset: (db: Database) => reset(db, "everything"),
  grantPack: (db: Database) => grant(db, "daily"),
};
