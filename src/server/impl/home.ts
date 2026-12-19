/**
 * Home screen data: today's puzzle, packs waiting, what you're reading and
 * what you've bound lately.
 */

import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { CardData } from "@/lib/cards/types";
import type { PuzzleMode } from "@/lib/puzzle/types";
import { books, cards, users } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/session";
import { toCardData } from "@/lib/cards/book-to-card";
import { countUnopened } from "@/lib/packs/store";
import {
  MODE_LABEL,
  modeForDate,
  puzzleNumber,
  tomeToday,
} from "@/lib/puzzle/schedule";
import { getPlay } from "@/lib/puzzle/store";

export interface HomeView {
  today: { date: string; number: number; mode: PuzzleMode; label: string };
  /** A few rare catalog cards for the landing hero. */
  showcase: Array<CardData>;
  me: {
    name: string;
    imported: boolean;
    played: { won: boolean } | null;
    unopened: number;
    counts: { bound: number; reading: number; proof: number };
    reading: Array<CardData>;
    recent: Array<CardData>;
  } | null;
}

export async function getHome(db: Database): Promise<HomeView> {
  const date = tomeToday();
  const mode = modeForDate(date);
  const today = {
    date,
    number: puzzleNumber(date),
    mode,
    label: MODE_LABEL[mode],
  };
  const user = await getSessionUser();
  if (!user) {
    const rows = await db
      .select()
      .from(books)
      .where(and(eq(books.inPool, true), isNotNull(books.coverUrl)))
      .orderBy(asc(books.readersCount))
      .limit(12);
    // Three different tiers when the catalog allows it, rarest in the middle.
    const picks = [rows[5], rows[0], rows[11]].filter(Boolean) as typeof rows;
    return { today, showcase: picks.map((b) => toCardData(b)), me: null };
  }

  const [me] = await db
    .select({ at: users.importedAt, name: users.displayName })
    .from(users)
    .where(eq(users.id, user.id));
  const counts = await db
    .select({ state: cards.state, n: sql<number>`count(*)` })
    .from(cards)
    .where(eq(cards.userId, user.id))
    .groupBy(cards.state);
  const pick = async (state: "reading" | "bound", limit: number) => {
    const rows = await db
      .select({ card: cards, book: books })
      .from(cards)
      .innerJoin(books, eq(books.id, cards.bookId))
      .where(and(eq(cards.userId, user.id), eq(cards.state, state)))
      .orderBy(desc(cards.updatedAt))
      .limit(limit);
    return rows.map((r) => toCardData(r.book, r.card));
  };
  const play = await getPlay(db, user.id, date);
  const n = (s: string) => counts.find((c) => c.state === s)?.n ?? 0;
  return {
    today,
    showcase: [],
    me: {
      name: me?.name ?? user.name,
      imported: Boolean(me?.at),
      played: play ? { won: play.won } : null,
      unopened: await countUnopened(db, user.id),
      counts: { bound: n("bound"), reading: n("reading"), proof: n("proof") },
      reading: await pick("reading", 6),
      recent: await pick("bound", 6),
    },
  };
}
