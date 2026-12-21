/**
 * Daily puzzle server functions. Public: no account needed to play.
 *
 * The server owns "today" (one Tome day, midnight America/New_York; see
 * `src/lib/puzzle/schedule.ts`). Clients never send a date, so future days
 * are unreachable. The hidden data (ratings, the answer name) only leaves
 * the server through `finishDailyFn`, after it replays the moves and
 * confirms the game is over.
 *
 * Every function also accepts `demo: { date, mode, salt }`, which plays an
 * unstored puzzle for any date/mode. That path calls `requireAdmin()` FIRST,
 * so anyone not on the ADMIN_EMAILS allowlist gets a 401/403 (tested in
 * `src/__tests__/server/demo-access.test.ts`).
 */

import { inArray } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { CardData } from "@/lib/cards/types";
import type { TrioResult } from "@/lib/puzzle/play";
import type { SeriesInfo } from "@/lib/catalog/series";
import type {
  Move,
  Puzzle,
  PuzzleBook,
  PuzzleMode,
  WordClue,
  WordPuzzle,
} from "@/lib/puzzle/types";
import type { WordState } from "@/lib/puzzle/word";
import type { DemoParams, PlayInput } from "@/server/daily-input";
import { books } from "@/db/schema";
import { getSessionUser, httpError, requireAdmin } from "@/lib/auth/session";
import { toCardData } from "@/lib/cards/book-to-card";
import { addCards } from "@/lib/cards/store";
import { aboutFrom, hookFrom } from "@/lib/catalog/blurb";
import { grantPack } from "@/lib/packs/store";
import { replayTrio, trioStatus } from "@/lib/puzzle/play";
import {
  MODE_LABEL,
  secondsUntilNextDay,
  tomeToday,
} from "@/lib/puzzle/schedule";
import {
  generateDemoPuzzle,
  getOrCreateDaily,
  getPlay,
  recordPlay,
} from "@/lib/puzzle/store";
import { MAX_GUESSES, toCents } from "@/lib/puzzle/trio";
import {
  MAX_MISSES,
  lettersOnly,
  parseMove,
  replayWord,
} from "@/lib/puzzle/word";

export type { DemoParams };

/**
 * A board tile as the client sees it while playing. Context only: there is
 * deliberately no rating, rating count, readers or anything derived from
 * them, and the description is cut down to story sentences (see
 * `src/lib/catalog/blurb.ts`), so nothing on the board leaks the answer.
 */
export interface BoardBook {
  id: number;
  title: string;
  authors: ReadonlyArray<string>;
  coverUrl: string | null;
  genre: string;
  year: number | null;
  pages: number | null;
  moods: ReadonlyArray<string>;
  series: SeriesInfo | null;
  /** One line for the tile. */
  hook: string | null;
  /** A few story sentences for the info sheet. */
  about: string | null;
}

/** Build board tiles, preferring the live catalog's display data (titles,
 * covers, descriptions and series are curated after a puzzle is stored). */
export async function boardBooks(
  db: Database,
  board: ReadonlyArray<PuzzleBook>,
): Promise<Array<BoardBook>> {
  const ids = board.map((b) => b.id);
  const rows = ids.length
    ? await db
        .select({
          id: books.id,
          title: books.title,
          authors: books.authors,
          coverUrl: books.coverUrl,
          description: books.description,
          pages: books.pages,
          moods: books.moods,
          year: books.releaseYear,
          seriesName: books.seriesName,
          seriesPosition: books.seriesPosition,
        })
        .from(books)
        .where(inArray(books.id, ids))
    : [];
  const live = new Map(rows.map((r) => [r.id, r]));
  return board.map((b) => {
    const r = live.get(b.id);
    const description = r?.description ?? b.description;
    return {
      id: b.id,
      // Display fields from the live catalog: curated titles/covers (see
      // quality.ts) reach boards stored before the fix. Ratings never do.
      title: r?.title ?? b.title,
      authors: r?.authors?.length ? r.authors : b.authors,
      coverUrl: r?.coverUrl ?? b.coverUrl,
      genre: b.genre,
      year: r?.year ?? b.year,
      pages: r?.pages ?? b.pages,
      moods: (r?.moods ?? b.moods).slice(0, 3),
      series: r?.seriesName
        ? { name: r.seriesName, position: r.seriesPosition ?? null }
        : null,
      hook: hookFrom(description),
      about: aboutFrom(description),
    };
  });
}

export interface DailyView {
  date: string;
  number: number;
  mode: PuzzleMode;
  label: string;
  demo: boolean;
  nextInSeconds: number;
  signedIn: boolean;
  trio: {
    books: Array<BoardBook>;
    targetCents: number | null;
    maxGuesses: number;
  } | null;
  word: {
    genre: string;
    length: number;
    mask: Array<string | null>;
    clues: Array<WordClue>;
    totalClues: number;
    maxMisses: number;
  } | null;
  /** A signed-in player's already-finished game for today (any device). */
  recorded: { moves: Array<Move>; hints: boolean } | null;
}

export interface WordPlay {
  state: Omit<WordState, "mask"> & { mask: Array<string | null> };
  clues: Array<WordClue>;
}

export interface PlayView {
  trio: Array<TrioResult> | null;
  word: WordPlay | null;
}

export interface RevealView {
  trio: {
    answerIds: [number, number, number];
    ratings: Record<number, number>;
    ratingsCounts: Record<number, number>;
  } | null;
  word: { answer: string; books: Array<CardData> } | null;
  /** The puzzle pack: granted now, already granted, or needs sign-in. */
  pack: "granted" | "already" | "sign-in";
}

// ─────────────────────────────────────────────────────────────────────────────
// Core (exported for tests)
// ─────────────────────────────────────────────────────────────────────────────

export async function resolvePuzzle(
  db: Database,
  demo: DemoParams | undefined,
): Promise<{ puzzle: Puzzle; demo: boolean }> {
  if (demo) {
    await requireAdmin();
    return {
      puzzle: await generateDemoPuzzle(db, demo.date, demo.mode, demo.salt),
      demo: true,
    };
  }
  return { puzzle: await getOrCreateDaily(db, tomeToday()), demo: false };
}

function play(puzzle: Puzzle, moves: Array<unknown>, hints: boolean): PlayView {
  if (puzzle.kind === "trio") {
    return { trio: replayTrio(puzzle, moves, { hints }), word: null };
  }
  const state = replayWord(puzzle, moves.map(parseMove));
  return {
    trio: null,
    word: { state, clues: puzzle.clues.slice(0, state.cluesShown) },
  };
}

function isOver(view: PlayView): { over: boolean; won: boolean } {
  if (view.trio) {
    const s = trioStatus(view.trio);
    return { over: s !== "playing", won: s === "won" };
  }
  const s = view.word!.state.status;
  return { over: s !== "playing", won: s === "won" };
}

export async function viewDaily(
  db: Database,
  demo?: DemoParams,
): Promise<DailyView> {
  const { puzzle, demo: isDemo } = await resolvePuzzle(db, demo);
  const user = await getSessionUser();
  const recorded =
    user && !isDemo ? await getPlay(db, user.id, puzzle.date) : null;
  const base = {
    date: puzzle.date,
    number: puzzle.number,
    mode: puzzle.mode,
    label: MODE_LABEL[puzzle.mode],
    demo: isDemo,
    nextInSeconds: secondsUntilNextDay(),
    signedIn: Boolean(user),
    recorded: recorded
      ? { moves: recorded.moves as Array<Move>, hints: recorded.hints }
      : null,
  };
  if (puzzle.kind === "trio") {
    return {
      ...base,
      trio: {
        books: await boardBooks(db, puzzle.books),
        targetCents: puzzle.targetCents,
        maxGuesses: MAX_GUESSES,
      },
      word: null,
    };
  }
  return { ...base, trio: null, word: wordBoard(puzzle) };
}

/** What a word board shows before any guess: no answer, only open clues. */
export function wordBoard(puzzle: WordPuzzle): NonNullable<DailyView["word"]> {
  const state = replayWord(puzzle, []);
  return {
    genre: puzzle.genre,
    length: lettersOnly(puzzle.answer).length,
    mask: state.mask,
    clues: puzzle.clues.slice(0, state.cluesShown),
    totalClues: puzzle.clues.length,
    maxMisses: MAX_MISSES,
  };
}

export async function playDaily(
  db: Database,
  input: PlayInput,
): Promise<PlayView> {
  const { puzzle } = await resolvePuzzle(db, input.demo);
  return play(puzzle, input.moves, input.hints);
}

export async function finishDaily(
  db: Database,
  input: PlayInput,
): Promise<RevealView> {
  const { puzzle, demo } = await resolvePuzzle(db, input.demo);
  const view = play(puzzle, input.moves, input.hints);
  const { over, won } = isOver(view);
  if (!over) throw httpError(403, "The puzzle isn't over yet");

  let pack: RevealView["pack"] = "sign-in";
  const user = await getSessionUser();
  if (user) {
    if (demo) {
      // Demo replays always pay out (to the admin only), keyed per replay.
      const ref = `demo:${puzzle.date}:${puzzle.mode}:${input.demo!.salt}`;
      pack = (await grantPack(db, user.id, "puzzle", ref))
        ? "granted"
        : "already";
    } else {
      await recordPlay(db, {
        userId: user.id,
        date: puzzle.date,
        moves: input.moves,
        hints: input.hints,
        won,
      });
      // Completion, not victory, earns the pack: a loss still counts.
      pack = (await grantPack(db, user.id, "puzzle", puzzle.date))
        ? "granted"
        : "already";
    }
  }

  if (puzzle.kind === "trio") {
    return {
      trio: {
        answerIds: puzzle.answerIds,
        ratings: Object.fromEntries(
          puzzle.books.map((b) => [b.id, toCents(b.rating)]),
        ),
        ratingsCounts: Object.fromEntries(
          puzzle.books.map((b) => [b.id, b.ratingsCount]),
        ),
      },
      word: null,
      pack,
    };
  }
  const rows = await db
    .select()
    .from(books)
    .where(inArray(books.id, puzzle.revealBookIds));
  return {
    trio: null,
    word: { answer: puzzle.answer, books: rows.map((r) => toCardData(r)) },
    pack,
  };
}

/**
 * Put today's books in the binder: the ones the player says they've read as
 * bound (read before Tome), the rest as unread proofs. Only after finishing.
 */
export async function saveDailyBooks(
  db: Database,
  input: { readIds: Array<number>; demo?: DemoParams },
): Promise<{ bound: number; proofs: number }> {
  const { puzzle, demo } = await resolvePuzzle(db, input.demo);
  const user = await getSessionUser();
  if (!user) throw httpError(401, "Sign in to keep cards");
  if (!demo && !(await getPlay(db, user.id, puzzle.date))) {
    throw httpError(403, "Finish today's puzzle first");
  }
  const ids =
    puzzle.kind === "trio"
      ? puzzle.books.map((b) => b.id)
      : puzzle.revealBookIds;
  const read = new Set(input.readIds.filter((id) => ids.includes(id)));
  const created = await addCards(
    db,
    user.id,
    ids.map((bookId) => ({
      bookId,
      state: read.has(bookId) ? ("bound" as const) : ("proof" as const),
      source: "daily" as const,
      sourceRef: `#${puzzle.number}`,
      preTome: read.has(bookId),
    })),
    { upgrade: false },
  );
  return {
    bound: created.filter((id) => read.has(id)).length,
    proofs: created.filter((id) => !read.has(id)).length,
  };
}
