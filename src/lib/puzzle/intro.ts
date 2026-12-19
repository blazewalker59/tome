/**
 * The daily's front door: where a visit starts, and what the intro card says.
 * Pure, so the rules are unit-tested.
 */

import type { PuzzleMode } from "@/lib/puzzle/types";

export type Entry = "intro" | "resume" | "done";

export interface SavedProgress {
  moves: number;
  status: "playing" | "won" | "lost";
}

/**
 * - finished (here, or recorded for this account on another device) → done:
 *   straight to the result, share and next-puzzle countdown
 * - started but not finished → resume: straight back into the board
 * - otherwise → intro: today's card with a Play button
 */
export function entryStage(
  saved: SavedProgress | null,
  recordedFinish: boolean,
): Entry {
  if (saved && saved.status !== "playing") return "done";
  if (recordedFinish && (!saved || saved.moves === 0)) return "done";
  if (saved && saved.moves > 0) return "resume";
  return "intro";
}

export interface IntroCopy {
  /** One plain-English sentence: what to do today. */
  rule: string;
  /** A tiny worked example, monospace. */
  example: string;
  /** How you get feedback / how many tries. */
  turns: string;
}

function stars(cents: number | null): string {
  return `★${((cents ?? 0) / 100).toFixed(2)}`;
}

export function introFor(
  mode: PuzzleMode,
  opts: {
    targetCents: number | null;
    maxGuesses: number;
    maxMisses: number;
    letters: number;
  },
): IntroCopy {
  const trioTurns = `${opts.maxGuesses} guesses of 3 books`;
  switch (mode) {
    case "highest":
      return {
        rule: "Fifteen books, their readers' ratings hidden. Pick the three rated highest.",
        example: "4.62 · 4.58 · 4.51  ✓",
        turns: `${trioTurns}. Each guess tells you how many you got right.`,
      };
    case "lowest":
      return {
        rule: "Fifteen books, their readers' ratings hidden. Pick the three rated lowest.",
        example: "3.41 · 3.55 · 3.60  ✓",
        turns: `${trioTurns}. Each guess tells you how many you got right.`,
      };
    case "middle":
      return {
        rule: "Fifteen books, ratings hidden. Pick the three in the middle: ranked 7th, 8th and 9th.",
        example: "#7 · #8 · #9 of 15  ✓",
        turns: `${trioTurns}. Each guess tells you how many you got right.`,
      };
    case "closest":
      return {
        rule: `Fifteen books, ratings hidden. Pick the three whose ratings sit closest to ${stars(opts.targetCents)}.`,
        example: `${stars(opts.targetCents)} ± a little, three times  ✓`,
        turns: `${trioTurns}. Each guess tells you how many you got right.`,
      };
    case "exact":
      return {
        rule: `Fifteen books, ratings hidden. Exactly one set of three averages ${stars(opts.targetCents)}. Find it.`,
        example: `(a + b + c) ÷ 3 = ${stars(opts.targetCents)}`,
        turns: `${trioTurns}. Each guess says how far off you are, and which way.`,
      };
    case "author":
      return {
        rule: "Name the author from a stack of clue cards. Type the whole name; spaces don't count.",
        example: `${"_".repeat(Math.min(opts.letters, 12))}  ${opts.letters} letters`,
        turns: `${opts.maxMisses} guesses. Letters turn green in place, yellow if they're elsewhere in the answer. Each miss deals a new clue.`,
      };
    case "title":
      return {
        rule: "Name the book from a stack of clue cards. Type the whole title; spaces don't count.",
        example: `${"_".repeat(Math.min(opts.letters, 12))}  ${opts.letters} letters`,
        turns: `${opts.maxMisses} guesses. Letters turn green in place, yellow if they're elsewhere in the answer. Each miss deals a new clue.`,
      };
  }
}
