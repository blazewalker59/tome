/**
 * Daily puzzle types. Seven modes rotate through the week on the same
 * 15-book board format (rating modes) or a word board (author / title).
 */

import type { PuzzleMode } from "@/db/schema";

export type { PuzzleMode };

export type TrioMode = "highest" | "lowest" | "closest" | "exact" | "middle";
export type WordMode = "author" | "title";

export const TRIO_MODES: ReadonlyArray<TrioMode> = [
  "highest",
  "lowest",
  "closest",
  "exact",
  "middle",
];

export function isTrioMode(mode: PuzzleMode): mode is TrioMode {
  return (TRIO_MODES as ReadonlyArray<string>).includes(mode);
}

/** A catalog book as the puzzle sees it. */
export interface PuzzleBook {
  id: number;
  title: string;
  authors: ReadonlyArray<string>;
  coverUrl: string | null;
  genre: string;
  /** Hardcover average rating, 0–5. */
  rating: number;
  ratingsCount: number;
  readersCount: number;
  year: number | null;
  pages: number | null;
  moods: ReadonlyArray<string>;
  description: string | null;
}

export interface TrioPuzzle {
  kind: "trio";
  mode: TrioMode;
  date: string;
  number: number;
  /** Board in display order (shuffled). */
  books: Array<PuzzleBook>;
  /** The one best trio. */
  answerIds: [number, number, number];
  /** Exact / closest only: the target average in cents. */
  targetCents: number | null;
  stats: TrioStats;
}

export interface TrioStats {
  /**
   * How clearly the answer beats the runner-up, in cents of trio average:
   * exact/closest → distance between the best and second-best trio's
   * distance to the target; set modes → the rating gap at the boundary
   * (3rd vs 4th, or the middle three vs their neighbours) divided by 3.
   */
  gapCents: number;
  /** Highest minus lowest rating on the board, in cents. */
  spreadCents: number;
  /** Boards drawn before one qualified. */
  attempts: number;
  /** Exact/closest: other trios within ±5¢ of the target. */
  nearMisses: number;
  /** Trios with a strictly higher average than the answer (of 455). */
  rankFromTop: number;
  relaxed: boolean;
}

export interface WordClue {
  label: string;
  text: string;
}

export interface WordPuzzle {
  kind: "word";
  mode: WordMode;
  date: string;
  number: number;
  /** The hidden answer, as displayed once solved ("J. R. R. Tolkien"). */
  answer: string;
  /** Clues in reveal order; `startClues` are shown before any guess. */
  clues: Array<WordClue>;
  startClues: number;
  /** Books revealed at the end (the author's titles, or the book itself). */
  revealBookIds: Array<number>;
  genre: string;
  stats: { candidates: number; letters: number; distinctLetters: number };
}

export type Puzzle = TrioPuzzle | WordPuzzle;

/** A move as stored/sent: a trio of book ids, or a word-mode letter/solve. */
export type Move = Array<number> | { letter: string } | { solve: string };
