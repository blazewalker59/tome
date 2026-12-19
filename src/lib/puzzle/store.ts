/**
 * Daily puzzles in D1. A day's puzzle is generated on first request and
 * stored, so it's identical for everyone all day and immune to later catalog
 * changes. Two first requests racing both generate the same deterministic
 * puzzle; `ON CONFLICT DO NOTHING` keeps one.
 */

import { and, eq, gte, inArray, lt } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { Puzzle, PuzzleMode } from "@/lib/puzzle/types";
import { dailyPlays, dailyPuzzles } from "@/db/schema";
import { loadPuzzlePool } from "@/lib/catalog/store";
import { generatePuzzle, versionFor } from "@/lib/puzzle/index";
import { addDays, modeForDate } from "@/lib/puzzle/schedule";

/** Word-mode answers aren't repeated within this many days. */
export const WORD_REPEAT_WINDOW_DAYS = 120;

export class CatalogEmptyError extends Error {
  constructor() {
    super("The catalog hasn't been seeded yet");
    this.name = "CatalogEmptyError";
  }
}

async function recentWordAnswers(
  db: Database,
  date: string,
): Promise<Array<string>> {
  const rows = await db
    .select({ mode: dailyPuzzles.mode, data: dailyPuzzles.data })
    .from(dailyPuzzles)
    .where(
      and(
        inArray(dailyPuzzles.mode, ["author", "title"]),
        gte(dailyPuzzles.date, addDays(date, -WORD_REPEAT_WINDOW_DAYS)),
        lt(dailyPuzzles.date, date),
      ),
    );
  return rows.map((r) => {
    const p = r.data as Puzzle;
    if (p.kind !== "word") return "";
    return p.mode === "author" ? p.answer : String(p.revealBookIds[0]);
  });
}

export async function getOrCreateDaily(
  db: Database,
  date: string,
): Promise<Puzzle> {
  const [row] = await db
    .select()
    .from(dailyPuzzles)
    .where(eq(dailyPuzzles.date, date));
  if (row) return row.data as Puzzle;

  const pool = await loadPuzzlePool(db);
  if (pool.length === 0) throw new CatalogEmptyError();
  const mode = modeForDate(date);
  const puzzle = generatePuzzle(date, pool, {
    mode,
    exclude: await recentWordAnswers(db, date),
  });
  await db
    .insert(dailyPuzzles)
    .values({ date, mode, data: puzzle, version: versionFor(mode) })
    .onConflictDoNothing();
  const [stored] = await db
    .select()
    .from(dailyPuzzles)
    .where(eq(dailyPuzzles.date, date));
  return (stored?.data as Puzzle | undefined) ?? puzzle;
}

/**
 * Admin demo: any date, any mode, never stored, and a salt so each replay can
 * be a fresh board. Real players never reach this (see `src/server/demo.ts`).
 */
export async function generateDemoPuzzle(
  db: Database,
  date: string,
  mode: PuzzleMode,
  salt: string,
): Promise<Puzzle> {
  const pool = await loadPuzzlePool(db);
  if (pool.length === 0) throw new CatalogEmptyError();
  return generatePuzzle(date, pool, { mode, salt });
}

/** Record a finished game; false if this player already finished that day. */
export async function recordPlay(
  db: Database,
  args: {
    userId: string;
    date: string;
    moves: Array<unknown>;
    hints: boolean;
    won: boolean;
  },
): Promise<boolean> {
  const r = await db.insert(dailyPlays).values(args).onConflictDoNothing();
  return r.meta.changes > 0;
}

export async function getPlay(db: Database, userId: string, date: string) {
  const [row] = await db
    .select()
    .from(dailyPlays)
    .where(and(eq(dailyPlays.userId, userId), eq(dailyPlays.date, date)));
  return row ?? null;
}
