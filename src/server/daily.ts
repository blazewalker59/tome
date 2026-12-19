/**
 * Server functions for the daily rating puzzle. Public: no session needed.
 *
 * The hidden ratings never leave the server until the game is over:
 *   - `getDailyBoardFn` sends the board and target, with no ratings.
 *   - `checkGuessFn` scores one trio and returns its average + direction
 *     (and, in the hint variant, which picks are in the answer).
 *   - `revealDailyFn` returns every rating and the answer, but only after
 *     replaying the caller's guesses and confirming the game really ended.
 *     Faking that means submitting four wrong guesses, which is losing.
 *
 * The puzzle is regenerated from (date, snapshot) on demand and memoised
 * per isolate. It's ~0.2 ms, so there's nothing to store.
 */

import { createServerFn } from "@tanstack/react-start";
import type { Difficulty, Puzzle, PuzzleBook } from "@/lib/puzzle/generate";
import type { GuessResult } from "@/lib/puzzle/play";
import type { PuzzleSnapshot } from "@/lib/puzzle/snapshot";
import {
  MAX_GUESSES,
  generatePuzzle,
  isValidDate,
  toCents,
} from "@/lib/puzzle/generate";
import { evaluateGuess, replayStatus } from "@/lib/puzzle/play";
import snapshotJson from "@/server/puzzle/snapshot.json";

const snapshot = snapshotJson as PuzzleSnapshot;
const DIFFICULTIES: ReadonlyArray<Difficulty> = ["easy", "medium", "hard"];

/** A board tile as the client sees it: everything except the rating. */
export interface BoardBook {
  id: string;
  title: string;
  authors: ReadonlyArray<string>;
  coverUrl: string | null;
  genre: string;
  year: number | null;
}

export interface DailyBoard {
  date: string;
  number: number;
  difficulty: Difficulty;
  targetCents: number;
  maxGuesses: number;
  books: Array<BoardBook>;
  attribution: string;
}

export interface DailyReveal {
  answerIds: [string, string, string];
  /** book id → rating in cents (the two-decimal value used for scoring). */
  ratings: Record<string, number>;
  ratingsCounts: Record<string, number>;
}

const cache = new Map<string, Puzzle>();

function puzzleFor(date: string, difficulty?: Difficulty): Puzzle {
  const key = `${date}|${difficulty ?? ""}`;
  let puzzle = cache.get(key);
  if (!puzzle) {
    puzzle = generatePuzzle(date, snapshot.books as Array<PuzzleBook>, {
      difficulty,
    });
    if (cache.size > 200) cache.clear();
    cache.set(key, puzzle);
  }
  return puzzle;
}

interface DayInput {
  date: string;
  difficulty?: Difficulty;
}

function parseDay(raw: unknown): DayInput {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("expected { date: 'YYYY-MM-DD' }");
  }
  const { date, difficulty } = raw as { date?: unknown; difficulty?: unknown };
  if (typeof date !== "string" || !isValidDate(date)) {
    throw new Error("date must be a real YYYY-MM-DD date");
  }
  if (date < "2026-01-01" || date > "2035-12-31") {
    throw new Error("date out of range");
  }
  if (
    difficulty !== undefined &&
    !DIFFICULTIES.includes(difficulty as Difficulty)
  ) {
    throw new Error("difficulty must be easy | medium | hard");
  }
  return { date, difficulty: difficulty as Difficulty | undefined };
}

function parseTrio(raw: unknown): Array<string> {
  if (
    !Array.isArray(raw) ||
    raw.length !== 3 ||
    !raw.every((x) => typeof x === "string")
  ) {
    throw new Error("a guess is an array of 3 book ids");
  }
  return raw as Array<string>;
}

export const getDailyBoardFn = createServerFn({ method: "GET" })
  .inputValidator(parseDay)
  .handler(({ data }): DailyBoard => {
    const p = puzzleFor(data.date, data.difficulty);
    return {
      date: p.date,
      number: p.number,
      difficulty: p.difficulty,
      targetCents: p.targetCents,
      maxGuesses: MAX_GUESSES,
      books: p.books.map((b) => ({
        id: b.id,
        title: b.title,
        authors: b.authors,
        coverUrl: b.coverUrl,
        genre: b.genre,
        year: b.year,
      })),
      attribution: snapshot.attribution,
    };
  });

export const checkGuessFn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => {
    const day = parseDay(raw);
    const { ids, hints } = raw as { ids?: unknown; hints?: unknown };
    return { ...day, ids: parseTrio(ids), hints: hints === true };
  })
  .handler(({ data }): GuessResult => {
    const p = puzzleFor(data.date, data.difficulty);
    return evaluateGuess(p, data.ids, { hints: data.hints });
  });

export const revealDailyFn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => {
    const day = parseDay(raw);
    const { guesses } = raw as { guesses?: unknown };
    if (!Array.isArray(guesses) || guesses.length > MAX_GUESSES) {
      throw new Error(`guesses must be an array of up to ${MAX_GUESSES} trios`);
    }
    return { ...day, guesses: guesses.map(parseTrio) };
  })
  .handler(({ data }): DailyReveal => {
    const p = puzzleFor(data.date, data.difficulty);
    if (replayStatus(p, data.guesses) === "playing") {
      throw new Error("The puzzle isn't over yet");
    }
    return {
      answerIds: p.answerIds,
      ratings: Object.fromEntries(
        p.books.map((b) => [b.id, toCents(b.rating)]),
      ),
      ratingsCounts: Object.fromEntries(
        p.books.map((b) => [b.id, b.ratingsCount]),
      ),
    };
  });
