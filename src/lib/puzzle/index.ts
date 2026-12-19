/**
 * One entry point for "make the puzzle for this date": picks the mode from
 * the weekly rotation (or an admin override) and dispatches.
 */

import type { Puzzle, PuzzleBook, PuzzleMode } from "@/lib/puzzle/types";
import { PUZZLE_MIN_RATINGS } from "@/lib/catalog/hardcover-map";
import { modeForDate } from "@/lib/puzzle/schedule";
import { TRIO_VERSION, generateTrioPuzzle } from "@/lib/puzzle/trio";
import { isTrioMode } from "@/lib/puzzle/types";
import { WORD_VERSION, generateWordPuzzle } from "@/lib/puzzle/word";

export interface GenerateOptions {
  mode?: PuzzleMode;
  salt?: string;
  /** Recent answers to avoid (word modes). */
  exclude?: ReadonlyArray<string>;
}

export function versionFor(mode: PuzzleMode): string {
  return isTrioMode(mode) ? TRIO_VERSION : WORD_VERSION;
}

/** Rating modes need averages that mean something. */
export function ratingPool(pool: ReadonlyArray<PuzzleBook>): Array<PuzzleBook> {
  return pool.filter((b) => b.ratingsCount >= PUZZLE_MIN_RATINGS);
}

export function generatePuzzle(
  date: string,
  pool: ReadonlyArray<PuzzleBook>,
  options: GenerateOptions = {},
): Puzzle {
  const mode = options.mode ?? modeForDate(date);
  return isTrioMode(mode)
    ? generateTrioPuzzle(date, mode, ratingPool(pool), { salt: options.salt })
    : generateWordPuzzle(date, mode, pool, {
        salt: options.salt,
        exclude: options.exclude,
      });
}
