/**
 * Daily rating puzzle — guess evaluation, game status and the share string.
 * Pure; runs on the server (authoritative check) and is safe on the client
 * (status + share text only ever see results the server already returned).
 */

import type { Puzzle } from "@/lib/puzzle/generate";
import {
  MAX_GUESSES,
  TRIO_SIZE,
  averageCents,
  formatCents,
  toCents,
} from "@/lib/puzzle/generate";

export type Direction = "high" | "low" | "exact";
export type Band = "exact" | "close" | "near" | "far";

export interface GuessResult {
  ids: [string, string, string];
  /** The trio's displayed average, in cents. */
  avgCents: number;
  /** guess − target, in cents. */
  deltaCents: number;
  direction: Direction;
  solved: boolean;
  /**
   * Hint variant only: for each picked id (same order as `ids`), whether it
   * is in the answer. Absent when the player plays without hints.
   */
  inAnswer?: [boolean, boolean, boolean];
}

export type GameStatus = "playing" | "won" | "lost";

export class InvalidGuessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidGuessError";
  }
}

export function evaluateGuess(
  puzzle: Pick<Puzzle, "books" | "answerIds" | "targetCents">,
  ids: ReadonlyArray<string>,
  options: { hints: boolean },
): GuessResult {
  if (ids.length !== TRIO_SIZE || new Set(ids).size !== TRIO_SIZE) {
    throw new InvalidGuessError(`A guess is ${TRIO_SIZE} different books`);
  }
  const byId = new Map(puzzle.books.map((b) => [b.id, b]));
  const picked = ids.map((id) => {
    const book = byId.get(id);
    if (!book) throw new InvalidGuessError(`${id} is not on today's board`);
    return book;
  });
  const avgCents = averageCents(picked.map((b) => toCents(b.rating)));
  const deltaCents = avgCents - puzzle.targetCents;
  const answer = new Set(puzzle.answerIds);
  // Uniqueness is a generator invariant, so "same average" and "same
  // trio" agree; checking the set keeps this correct even if it didn't.
  const solved = ids.every((id) => answer.has(id));
  const result: GuessResult = {
    ids: [ids[0]!, ids[1]!, ids[2]!],
    avgCents,
    deltaCents,
    direction: deltaCents === 0 ? "exact" : deltaCents > 0 ? "high" : "low",
    solved,
  };
  if (options.hints) {
    result.inAnswer = [
      answer.has(ids[0]!),
      answer.has(ids[1]!),
      answer.has(ids[2]!),
    ];
  }
  return result;
}

export function gameStatus(guesses: ReadonlyArray<GuessResult>): GameStatus {
  if (guesses.some((g) => g.solved)) return "won";
  return guesses.length >= MAX_GUESSES ? "lost" : "playing";
}

/**
 * Replay a client's guesses against the real puzzle. The reveal endpoint
 * uses this so ratings are only released once the game is genuinely over
 * (solved, or out of guesses) — the client's own word isn't enough.
 */
export function replayStatus(
  puzzle: Pick<Puzzle, "books" | "answerIds" | "targetCents">,
  guesses: ReadonlyArray<ReadonlyArray<string>>,
): GameStatus {
  if (guesses.length > MAX_GUESSES) {
    throw new InvalidGuessError(`At most ${MAX_GUESSES} guesses`);
  }
  return gameStatus(
    guesses.map((ids) => evaluateGuess(puzzle, ids, { hints: false })),
  );
}

/** How close a guess landed, for colour and the share string. */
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

/**
 * Spoiler-free share text. Each line is the closeness colour plus which way
 * the guess missed (⬇️ = was too high, go lower). It never includes the
 * guessed averages or titles, so posting it can't give the answer away.
 * With hints on, each line also counts how many picks were in the answer.
 */
export function shareText(args: {
  number: number;
  targetCents: number;
  guesses: ReadonlyArray<GuessResult>;
  hints: boolean;
}): string {
  const status = gameStatus(args.guesses);
  const lines = args.guesses.map((g) => {
    const arrow =
      g.direction === "exact" ? "🎯" : g.direction === "high" ? "⬇️" : "⬆️";
    let line = `${BAND_EMOJI[bandFor(g.deltaCents)]}${arrow}`;
    if (args.hints && g.inAnswer) {
      const hits = g.inAnswer.filter(Boolean).length;
      line += ` ${"🟢".repeat(hits)}${"⚫".repeat(TRIO_SIZE - hits)}`;
    }
    return line;
  });
  const score =
    status === "won"
      ? `${args.guesses.length}/${MAX_GUESSES}`
      : `X/${MAX_GUESSES}`;
  return [
    `Tome Daily #${args.number} · ★ ${formatCents(args.targetCents)}`,
    ...lines,
    `${score}${args.hints ? " · hints" : ""}`,
  ].join("\n");
}
