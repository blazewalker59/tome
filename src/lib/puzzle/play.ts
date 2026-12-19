/**
 * Daily puzzle play rules: rating-mode guess evaluation, game status, and a
 * spoiler-free share string for every mode. Pure.
 *
 * Feedback per rating mode:
 *   highest / lowest / middle / closest (find a set) → the trio's average and
 *       how many of the three picks are in the answer ("2 of 3"); closest
 *       also shows the average's distance from its target.
 *   exact (hit a target average) → the trio's average, how far it is from
 *       the target, and which way.
 * The optional hint toggle (off by default) additionally marks WHICH picks
 * are in the answer.
 */

import type { PuzzleMode, TrioMode, TrioPuzzle } from "@/lib/puzzle/types";
import type { WordState } from "@/lib/puzzle/word";
import { MODE_LABEL } from "@/lib/puzzle/schedule";
import {
  MAX_GUESSES,
  averageCents,
  formatCents,
  toCents,
} from "@/lib/puzzle/trio";
import { MAX_MISSES } from "@/lib/puzzle/word";

export type Direction = "high" | "low" | "exact";
export type Band = "exact" | "close" | "near" | "far";

export interface TrioResult {
  ids: [number, number, number];
  avgCents: number;
  solved: boolean;
  /** Set modes (all but exact): how many picks are in the answer. */
  correct: number | null;
  /** Modes with a target (exact, closest): trio average − target, cents. */
  deltaCents: number | null;
  direction: Direction | null;
  /** Hint variant only: per pick, whether it's in the answer. */
  inAnswer?: [boolean, boolean, boolean];
}

export class InvalidGuessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidGuessError";
  }
}

/** Modes with a visible target rating. */
export function hasTarget(mode: TrioMode): boolean {
  return mode === "exact" || mode === "closest";
}

/** Modes scored by "how many picks are right". */
export function isSetMode(mode: TrioMode): boolean {
  return mode !== "exact";
}

export function parseTrio(raw: unknown): [number, number, number] {
  if (
    !Array.isArray(raw) ||
    raw.length !== 3 ||
    !raw.every((x) => Number.isInteger(x)) ||
    new Set(raw).size !== 3
  ) {
    throw new InvalidGuessError("A guess is 3 different book ids");
  }
  return raw as [number, number, number];
}

export function evaluateTrio(
  puzzle: Pick<TrioPuzzle, "mode" | "books" | "answerIds" | "targetCents">,
  ids: ReadonlyArray<number>,
  options: { hints: boolean },
): TrioResult {
  const trio = parseTrio(ids);
  const byId = new Map(puzzle.books.map((b) => [b.id, b]));
  const picked = trio.map((id) => {
    const b = byId.get(id);
    if (!b) throw new InvalidGuessError(`${id} is not on today's board`);
    return b;
  });
  const avgCents = averageCents(picked.map((b) => toCents(b.rating)));
  const answer = new Set(puzzle.answerIds);
  const flags = trio.map((id) => answer.has(id)) as [boolean, boolean, boolean];
  const hits = flags.filter(Boolean).length;
  const target = hasTarget(puzzle.mode) ? puzzle.targetCents : null;
  const deltaCents = target === null ? null : avgCents - target;
  const result: TrioResult = {
    ids: trio,
    avgCents,
    solved: hits === 3,
    correct: isSetMode(puzzle.mode) ? hits : null,
    deltaCents,
    direction:
      deltaCents === null
        ? null
        : deltaCents === 0
          ? "exact"
          : deltaCents > 0
            ? "high"
            : "low",
  };
  if (options.hints) result.inAnswer = flags;
  return result;
}

export type GameStatus = "playing" | "won" | "lost";

export function trioStatus(results: ReadonlyArray<TrioResult>): GameStatus {
  if (results.some((r) => r.solved)) return "won";
  return results.length >= MAX_GUESSES ? "lost" : "playing";
}

/** Replay a client's guesses against the real puzzle (server-side gate). */
export function replayTrio(
  puzzle: Pick<TrioPuzzle, "mode" | "books" | "answerIds" | "targetCents">,
  guesses: ReadonlyArray<unknown>,
  options: { hints: boolean },
): Array<TrioResult> {
  if (guesses.length > MAX_GUESSES) {
    throw new InvalidGuessError(`At most ${MAX_GUESSES} guesses`);
  }
  const results: Array<TrioResult> = [];
  for (const g of guesses) {
    if (trioStatus(results) !== "playing") break;
    results.push(evaluateTrio(puzzle, parseTrio(g), options));
  }
  return results;
}

export function bandFor(deltaCents: number): Band {
  const d = Math.abs(deltaCents);
  if (d === 0) return "exact";
  if (d <= 5) return "close";
  if (d <= 15) return "near";
  return "far";
}

const BAND_EMOJI: Record<Band, string> = {
  exact: "🟩",
  close: "🟨",
  near: "🟧",
  far: "🟥",
};

const MODE_EMOJI: Record<PuzzleMode, string> = {
  highest: "⬆️",
  lowest: "⬇️",
  middle: "↔️",
  exact: "🎯",
  closest: "📍",
  author: "✍️",
  title: "📖",
};

export function shareHeader(
  number: number,
  mode: PuzzleMode,
  targetCents: number | null,
): string {
  const target = targetCents === null ? "" : ` ★${formatCents(targetCents)}`;
  return `Tome Daily #${number} · ${MODE_LABEL[mode]}${target} ${MODE_EMOJI[mode]}`;
}

/**
 * Rating modes. Target modes show closeness + which way it missed; set modes
 * show how many picks were right (sorted, so not which). Never titles or
 * averages, so posting it can't spoil the answer.
 */
export function trioShareText(args: {
  number: number;
  mode: TrioMode;
  targetCents: number | null;
  results: ReadonlyArray<TrioResult>;
  hints: boolean;
}): string {
  const lines = args.results.map((r) => {
    if (r.solved) return r.correct === null ? "🟩🎯" : "🟩🟩🟩";
    if (r.correct === null && r.deltaCents !== null) {
      const arrow = r.direction === "high" ? "⬇️" : "⬆️";
      return `${BAND_EMOJI[bandFor(r.deltaCents)]}${arrow}`;
    }
    const c = r.correct ?? 0;
    return `${"🟩".repeat(c)}${"⬛".repeat(3 - c)}`;
  });
  const status = trioStatus(args.results);
  const score =
    status === "won"
      ? `${args.results.length}/${MAX_GUESSES}`
      : `X/${MAX_GUESSES}`;
  return [
    shareHeader(args.number, args.mode, args.targetCents),
    ...lines,
    `${score}${args.hints ? " · hints" : ""}`,
  ].join("\n");
}

/**
 * Word modes: one row per guess, Wordle-style (🟩 right place, 🟨 elsewhere
 * in the answer, ⬛ not in it). Rows show only colours, never letters, so
 * the share stays spoiler-free. High contrast swaps to 🟧 / 🟦.
 */
export function wordShareText(args: {
  number: number;
  mode: "author" | "title";
  state: Pick<WordState, "results" | "misses" | "status">;
  highContrast?: boolean;
}): string {
  const sq = args.highContrast
    ? { correct: "🟧", present: "🟦", absent: "⬛" }
    : { correct: "🟩", present: "🟨", absent: "⬛" };
  const rows = args.state.results
    .filter((r) => !r.repeat)
    .map((r) => (r.marks ?? []).map((m) => sq[m]).join(""));
  const score =
    args.state.status === "won"
      ? `${args.state.misses}/${MAX_MISSES} misses`
      : `X · ${MAX_MISSES}/${MAX_MISSES} misses`;
  return [shareHeader(args.number, args.mode, null), ...rows, score].join("\n");
}

export { formatCents };
