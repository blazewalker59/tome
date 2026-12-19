/**
 * Rating modes: a board of 15 books with hidden Hardcover averages, and one
 * trio to find in four guesses.
 *
 *   highest  the three highest-rated books
 *   lowest   the three lowest-rated books
 *   middle   the three books ranked 7th–9th (the board's "most average")
 *   exact    the one trio whose average, to two decimals, equals the target
 *            (only possible in the sparse tails of the trio distribution)
 *   closest  the three books whose own ratings are nearest a mid-range
 *            target (see `pickClosest` for why not the trio average)
 *
 * Every mode guarantees exactly one best answer AND a margin over the
 * runner-up (see `TrioStats.gapCents`), so a near miss is visibly a miss.
 *
 * Ratings are integer cents (4.07 → 407), the same two-decimal values the
 * reveal prints. A trio's average is `sum / 3`; rounded for display it never
 * ties (a sum mod 3 gives a fraction of 0, ⅓ or ⅔, never ½).
 *
 * Pure and deterministic: the result is a function of (date, mode, pool,
 * salt). The production puzzle is generated once and stored, so a later
 * catalog change can't alter a board someone has played.
 */

import type { Rng } from "@/lib/puzzle/rng";
import type {
  PuzzleBook,
  TrioMode,
  TrioPuzzle,
  TrioStats,
} from "@/lib/puzzle/types";
import { hashSeed, mulberry32, randInt, shuffled } from "@/lib/puzzle/rng";
import { puzzleNumber } from "@/lib/puzzle/schedule";

export const TRIO_VERSION = "trio-v1";
export const BOARD_SIZE = 15;
export const MAX_GUESSES = 4;
export const MAX_PER_GENRE = 4;
export const NEAR_MISS_WINDOW = 5;

/** Set modes: rating gap (cents) at the answer's boundary. */
export const SET_GAP = { highest: 6, lowest: 6, middle: 4 } as const;
/** Closest: the 4th-nearest book is at least this much further (cents). */
export const CLOSEST_GAP = 4;
/** Exact: other trios' displayed averages stay at least this far away. */
export const EXACT_MIN_GAP = 2;
/** Exact: the answer may not be among this many most extreme trios. */
export const EXACT_EDGE = 4;

export class PuzzleGenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PuzzleGenerationError";
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Arithmetic helpers
// ─────────────────────────────────────────────────────────────────────────────

export function toCents(rating: number): number {
  return Math.round(rating * 100);
}

export function averageCents(cents: ReadonlyArray<number>): number {
  return Math.round(cents.reduce((a, b) => a + b, 0) / cents.length);
}

export function formatCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

export interface Trio {
  idx: [number, number, number];
  sum: number;
  avg: number;
}

export function allTrios(cents: ReadonlyArray<number>): Array<Trio> {
  const out: Array<Trio> = [];
  for (let i = 0; i < cents.length; i++)
    for (let j = i + 1; j < cents.length; j++)
      for (let k = j + 1; k < cents.length; k++) {
        const sum = cents[i]! + cents[j]! + cents[k]!;
        out.push({ idx: [i, j, k], sum, avg: Math.round(sum / 3) });
      }
  return out;
}

export function histogramOf(trios: ReadonlyArray<Trio>): Map<number, number> {
  const h = new Map<number, number>();
  for (const t of trios) h.set(t.avg, (h.get(t.avg) ?? 0) + 1);
  return h;
}

export function nearestGap(
  h: ReadonlyMap<number, number>,
  avg: number,
): number {
  if ((h.get(avg) ?? 0) > 1) return 0;
  let best = Infinity;
  for (const [other] of h)
    if (other !== avg) best = Math.min(best, Math.abs(other - avg));
  return best;
}

export function nearMissCount(
  h: ReadonlyMap<number, number>,
  avg: number,
  window = NEAR_MISS_WINDOW,
): number {
  let n = 0;
  for (let d = -window; d <= window; d++) if (d !== 0) n += h.get(avg + d) ?? 0;
  return n;
}

// ─────────────────────────────────────────────────────────────────────────────
// Board drawing
// ─────────────────────────────────────────────────────────────────────────────

function normTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Greedy draw from a shuffled candidate list under the variety caps:
 * ≤ MAX_PER_GENRE per genre, one book per author, no repeated titles.
 */
export function drawVaried(
  candidates: ReadonlyArray<PuzzleBook>,
  n: number,
  taken: Array<PuzzleBook> = [],
): Array<PuzzleBook> | null {
  const genres = new Map<string, number>();
  const authors = new Set<string>();
  const titles = new Set<string>();
  const ids = new Set<number>();
  for (const b of taken) {
    genres.set(b.genre, (genres.get(b.genre) ?? 0) + 1);
    authors.add((b.authors[0] ?? "").toLowerCase());
    titles.add(normTitle(b.title));
    ids.add(b.id);
  }
  const out = [...taken];
  for (const b of candidates) {
    if (out.length === taken.length + n) break;
    const author = (b.authors[0] ?? "").toLowerCase();
    const title = normTitle(b.title);
    if (ids.has(b.id) || titles.has(title) || authors.has(author)) continue;
    if ((genres.get(b.genre) ?? 0) >= MAX_PER_GENRE) continue;
    out.push(b);
    ids.add(b.id);
    titles.add(title);
    authors.add(author);
    genres.set(b.genre, (genres.get(b.genre) ?? 0) + 1);
  }
  return out.length === taken.length + n ? out : null;
}

/** Tail-weighted board for exact mode: a few highs, a few lows, a cluster. */
function drawExactBoard(rng: Rng, sorted: ReadonlyArray<PuzzleBook>) {
  const n = sorted.length;
  const quint = Math.max(3, Math.floor(n / 5));
  const top = shuffled(rng, sorted.slice(n - quint));
  const bottom = shuffled(rng, sorted.slice(0, quint));
  const median = toCents(sorted[Math.floor(n / 2)]!.rating);
  const centre = median + randInt(rng, 11) - 5;
  const mid = shuffled(
    rng,
    sorted.filter((b) => Math.abs(toCents(b.rating) - centre) <= 25),
  );
  const a = drawVaried(top, 3);
  const b = a && drawVaried(bottom, 3, a);
  return b && drawVaried(mid, BOARD_SIZE - 6, b);
}

// ─────────────────────────────────────────────────────────────────────────────
// Answer selection per mode
// ─────────────────────────────────────────────────────────────────────────────

interface Found {
  answer: [number, number, number];
  targetCents: number | null;
  gapCents: number;
  nearMisses: number;
}

/** Board indices sorted by rating, highest first (ties by id). */
function rankDesc(board: ReadonlyArray<PuzzleBook>): Array<number> {
  return board
    .map((_, i) => i)
    .sort(
      (a, b) =>
        toCents(board[b]!.rating) - toCents(board[a]!.rating) ||
        board[a]!.id - board[b]!.id,
    );
}

function pickSet(
  mode: "highest" | "lowest" | "middle",
  board: ReadonlyArray<PuzzleBook>,
  minGap: number,
): Found | null {
  const order = rankDesc(board);
  const c = order.map((i) => toCents(board[i]!.rating));
  let slots: [number, number, number];
  let gap: number;
  if (mode === "highest") {
    slots = [0, 1, 2];
    gap = c[2]! - c[3]!;
  } else if (mode === "lowest") {
    slots = [12, 13, 14];
    gap = c[11]! - c[12]!;
  } else {
    slots = [6, 7, 8];
    gap = Math.min(c[5]! - c[6]!, c[8]! - c[9]!);
  }
  if (gap < minGap) return null;
  return {
    answer: slots.map((s) => order[s]!) as [number, number, number],
    targetCents: null,
    gapCents: gap,
    nearMisses: 0,
  };
}

function pickExact(
  rng: Rng,
  board: ReadonlyArray<PuzzleBook>,
  side: "high" | "low",
  minGap: number,
): Found | null {
  const cents = board.map((b) => toCents(b.rating));
  const trios = allTrios(cents);
  const h = histogramOf(trios);
  const ranked = trios.map((t) => t.avg).sort((a, b) => b - a);
  const ceiling = ranked[EXACT_EDGE - 1]!;
  const floor = ranked[ranked.length - EXACT_EDGE]!;
  const median = ranked[Math.floor(ranked.length / 2)]!;
  const eligible = trios.filter(
    (t) =>
      h.get(t.avg) === 1 &&
      t.avg < ceiling &&
      t.avg > floor &&
      t.avg >= median === (side === "high") &&
      nearestGap(h, t.avg) >= minGap,
  );
  if (eligible.length === 0) return null;
  const t = eligible[randInt(rng, eligible.length)]!;
  return {
    answer: t.idx,
    targetCents: t.avg,
    gapCents: nearestGap(h, t.avg),
    nearMisses: nearMissCount(h, t.avg),
  };
}

/**
 * Closest: a target rating in the middle of the board's range; the answer is
 * the three books whose OWN ratings are nearest it. A trio-average version
 * can't work mid-range: 455 trio averages pack the middle so densely that
 * the best and second-best differ by a third of a cent. Per-book distance
 * keeps one clear answer with a real margin (4th-nearest minus 3rd-nearest).
 */
function pickClosest(
  rng: Rng,
  board: ReadonlyArray<PuzzleBook>,
  minGap: number,
): Found | null {
  const cents = board.map((b) => toCents(b.rating));
  const sorted = [...cents].sort((a, b) => a - b);
  const lo = sorted[4]!;
  const hi = sorted[10]!;
  const valid: Array<{
    target: number;
    idx: [number, number, number];
    gap: number;
  }> = [];
  for (let target = lo; target <= hi; target++) {
    const byDist = cents
      .map((c, i) => ({ i, d: Math.abs(c - target), id: board[i]!.id }))
      .sort((a, b) => a.d - b.d || a.id - b.id);
    const gap = byDist[3]!.d - byDist[2]!.d;
    if (gap >= minGap) {
      valid.push({
        target,
        idx: [byDist[0]!.i, byDist[1]!.i, byDist[2]!.i],
        gap,
      });
    }
  }
  if (valid.length === 0) return null;
  const pick = valid[randInt(rng, valid.length)]!;
  return {
    answer: pick.idx,
    targetCents: pick.target,
    gapCents: pick.gap,
    nearMisses: 0,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Entry point
// ─────────────────────────────────────────────────────────────────────────────

export interface TrioOptions {
  /** Extra seed material (admin demo replays use a fresh salt). */
  salt?: string;
  maxAttempts?: number;
}

export function generateTrioPuzzle(
  date: string,
  mode: TrioMode,
  pool: ReadonlyArray<PuzzleBook>,
  options: TrioOptions = {},
): TrioPuzzle {
  if (pool.length < BOARD_SIZE * 2) {
    throw new PuzzleGenerationError(
      `Rating pool has ${pool.length} books; need at least ${BOARD_SIZE * 2}`,
    );
  }
  const rng = mulberry32(
    hashSeed(
      `tome-daily:${TRIO_VERSION}:${date}:${mode}:${options.salt ?? ""}`,
    ),
  );
  // Sorted once with an id tiebreak: pool *order* never matters.
  const sorted = [...pool].sort((a, b) => a.rating - b.rating || a.id - b.id);
  const side = rng() < 0.5 ? "high" : "low";
  const maxAttempts = options.maxAttempts ?? 500;

  for (const relaxed of [false, true]) {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const board =
        mode === "exact"
          ? drawExactBoard(rng, sorted)
          : drawVaried(shuffled(rng, sorted), BOARD_SIZE);
      if (!board) continue;
      let found: Found | null;
      switch (mode) {
        case "highest":
        case "lowest":
        case "middle":
          found = pickSet(mode, board, relaxed ? 1 : SET_GAP[mode]);
          break;
        case "exact":
          found = pickExact(
            rng,
            board,
            relaxed ? (rng() < 0.5 ? "high" : "low") : side,
            relaxed ? 1 : EXACT_MIN_GAP,
          );
          break;
        case "closest":
          found = pickClosest(rng, board, relaxed ? 1 : CLOSEST_GAP);
          break;
      }
      if (!found) continue;
      const cents = board.map((b) => toCents(b.rating));
      const answerIds = found.answer.map((i) => board[i]!.id) as [
        number,
        number,
        number,
      ];
      const answerAvg = averageCents(found.answer.map((i) => cents[i]!));
      const stats: TrioStats = {
        gapCents: found.gapCents,
        spreadCents: Math.max(...cents) - Math.min(...cents),
        attempts: attempt,
        nearMisses: found.nearMisses,
        rankFromTop: allTrios(cents).filter((t) => t.avg > answerAvg).length,
        relaxed,
      };
      return {
        kind: "trio",
        mode,
        date,
        number: puzzleNumber(date),
        books: shuffled(rng, board),
        answerIds,
        targetCents: found.targetCents,
        stats,
      };
    }
  }
  throw new PuzzleGenerationError(
    `No ${mode} puzzle for ${date}; pool too uniform?`,
  );
}
