/**
 * Daily rating puzzle — board + target generator. Pure, deterministic, no I/O.
 *
 * The game: a board of 15 books, each with a hidden average rating. Find the
 * ONE trio whose average rating, shown to two decimals, equals the target.
 *
 * ## Arithmetic
 *
 * Ratings are handled as integer cents (4.07 → 407) — the same two-decimal
 * value the reveal screen prints, so a player can check the answer by hand
 * and float error can never decide a game. A trio's displayed average is
 * `round((a + b + c) / 3)` cents. The sum of three integers divided by 3
 * has a fractional part of 0, ⅓ or ⅔ — never ½ — so rounding has no ties
 * and is identical on every runtime.
 *
 * ## Generation
 *
 *   1. Seed an RNG from the date. Pick the difficulty from the weekday.
 *   2. Build a board from the pool: a few beloved (top quintile), a few
 *      low-rated (bottom quintile), and a middle cluster whose width is
 *      the difficulty dial. Genre and author caps keep it varied.
 *   3. Enumerate all C(15,3) = 455 trios. A trio is an eligible answer when
 *        - no other trio shares its displayed average (uniqueness),
 *        - no other trio's average is within `minGap - 1` cents of it
 *          (so a near-miss is visibly different, not a coin flip),
 *        - the count of other trios within ±5¢ (the "near-miss density")
 *          falls in the difficulty's band, and
 *        - it isn't among the difficulty's `edge` highest/lowest trios.
 *   4. Pick one eligible trio with the RNG. If none, draw a new board.
 *
 * Every step consumes the same RNG stream, so the whole result is a pure
 * function of (date, pool, version).
 */

import type { Rng } from "@/lib/puzzle/rng";
import { hashSeed, mulberry32, randInt, shuffled } from "@/lib/puzzle/rng";

/** Bump when the algorithm changes so old dates don't silently reshuffle. */
export const GENERATOR_VERSION = "v2";
export const BOARD_SIZE = 15;
export const TRIO_SIZE = 3;
export const MAX_GUESSES = 4;
/** Puzzle #1 is this date. */
export const PUZZLE_EPOCH = "2026-12-01";
/** Near-miss density is counted within ± this many cents of the target. */
export const NEAR_MISS_WINDOW = 5;

export type Difficulty = "easy" | "medium" | "hard";

export interface PuzzleBook {
  /** Stable id, `hc:<hardcover id>`. */
  id: string;
  hardcoverId: number;
  title: string;
  authors: ReadonlyArray<string>;
  coverUrl: string | null;
  genre: string;
  /** Hardcover average rating, 0–5. */
  rating: number;
  ratingsCount: number;
  year: number | null;
}

export interface DifficultyProfile {
  /** Books drawn from the top / bottom quintile of the pool by rating. */
  high: number;
  low: number;
  /**
   * Half-width (cents) of the band around the pool median that the
   * middle cluster is drawn from. Narrow band = tight cluster = hard.
   */
  midBand: number;
  /** Every other trio's displayed average is ≥ this many cents away. */
  minGap: number;
  /** Allowed count of other trios within ±NEAR_MISS_WINDOW cents. */
  nearMiss: { min: number; max: number };
  /**
   * The answer may not be among the N highest or N lowest trios. Without
   * this, uniqueness pushes answers into the sparse tails (where averages
   * are rare), and "pick the three most beloved" becomes a strategy.
   */
  edge: number;
}

export const DIFFICULTY: Record<Difficulty, DifficultyProfile> = {
  easy: {
    high: 4,
    low: 4,
    midBand: 40,
    minGap: 3,
    nearMiss: { min: 0, max: 8 },
    edge: 1,
  },
  medium: {
    high: 3,
    low: 3,
    midBand: 25,
    minGap: 1,
    nearMiss: { min: 9, max: 22 },
    edge: 10,
  },
  hard: {
    high: 2,
    low: 2,
    midBand: 15,
    minGap: 1,
    nearMiss: { min: 23, max: 455 },
    edge: 25,
  },
};

export interface PuzzleStats {
  /** Cents between the target and the nearest other trio's average. */
  gapCents: number;
  /** Other trios within ±NEAR_MISS_WINDOW cents of the target. */
  nearMisses: number;
  /** Highest minus lowest rating on the board, in cents. */
  spreadCents: number;
  /** Boards drawn before one had an eligible answer. */
  attempts: number;
  /** How many of the 455 trios had a strictly higher average. */
  rankFromTop: number;
  /**
   * True when no board met the profile within `maxAttempts` and the
   * generator fell back to RELAXED (uniqueness only). Never expected with
   * a healthy pool; surfaced so stats and tests can catch it.
   */
  relaxed: boolean;
}

/** Last-resort profile: keep uniqueness, drop every difficulty bound. */
export const RELAXED: Omit<DifficultyProfile, "high" | "low" | "midBand"> = {
  minGap: 1,
  nearMiss: { min: 0, max: Infinity },
  edge: 1,
};

export interface Puzzle {
  date: string;
  number: number;
  difficulty: Difficulty;
  version: string;
  /** Target average in cents (412 → "4.12"). */
  targetCents: number;
  /** Board in display order (shuffled — never sorted by rating). */
  books: Array<PuzzleBook>;
  answerIds: [string, string, string];
  stats: PuzzleStats;
}

export class PuzzleGenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PuzzleGenerationError";
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Small pure helpers (exported for tests and the play module)
// ─────────────────────────────────────────────────────────────────────────────

export function toCents(rating: number): number {
  return Math.round(rating * 100);
}

/** Displayed average of a set of cent values, in cents. */
export function averageCents(cents: ReadonlyArray<number>): number {
  return Math.round(cents.reduce((a, b) => a + b, 0) / cents.length);
}

export function formatCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDate(date: string): boolean {
  const m = DATE_RE.exec(date);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return d.toISOString().slice(0, 10) === date;
}

function utcDay(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!) / 86_400_000;
}

/** Puzzle number: 1 on PUZZLE_EPOCH, +1 per day. */
export function puzzleNumber(date: string): number {
  return utcDay(date) - utcDay(PUZZLE_EPOCH) + 1;
}

/**
 * Difficulty ramps through the week, newspaper-puzzle style:
 * Mon/Tue easy · Wed/Thu/Sun medium · Fri/Sat hard.
 */
export function difficultyForDate(date: string): Difficulty {
  const weekday = new Date(utcDay(date) * 86_400_000).getUTCDay(); // 0 = Sun
  if (weekday === 1 || weekday === 2) return "easy";
  if (weekday === 5 || weekday === 6) return "hard";
  return "medium";
}

function normTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// ─────────────────────────────────────────────────────────────────────────────
// Board construction
// ─────────────────────────────────────────────────────────────────────────────

/** Max books of any one genre on a board. */
export const MAX_PER_GENRE = 4;

interface BoardPicker {
  picked: Array<PuzzleBook>;
  genres: Map<string, number>;
  authors: Set<string>;
  titles: Set<string>;
  ids: Set<string>;
}

function tryAdd(board: BoardPicker, book: PuzzleBook): boolean {
  const author = (book.authors[0] ?? "").toLowerCase();
  const title = normTitle(book.title);
  if (board.ids.has(book.id) || board.titles.has(title)) return false;
  if (author && board.authors.has(author)) return false;
  if ((board.genres.get(book.genre) ?? 0) >= MAX_PER_GENRE) return false;
  board.picked.push(book);
  board.ids.add(book.id);
  board.titles.add(title);
  if (author) board.authors.add(author);
  board.genres.set(book.genre, (board.genres.get(book.genre) ?? 0) + 1);
  return true;
}

function fill(
  board: BoardPicker,
  candidates: ReadonlyArray<PuzzleBook>,
  n: number,
): boolean {
  let added = 0;
  for (const book of candidates) {
    if (added === n) break;
    if (tryAdd(board, book)) added++;
  }
  return added === n;
}

/**
 * Draw one board (or null if the pool can't satisfy the profile under the
 * genre/author caps this time round).
 */
export function drawBoard(
  rng: Rng,
  sortedPool: ReadonlyArray<PuzzleBook>,
  profile: DifficultyProfile,
): Array<PuzzleBook> | null {
  const n = sortedPool.length;
  const quint = Math.max(profile.high, profile.low, Math.floor(n / 5));
  const top = sortedPool.slice(n - quint);
  const bottom = sortedPool.slice(0, quint);
  const median = toCents(sortedPool[Math.floor(n / 2)]!.rating);
  // Jitter the band centre a little so mid clusters aren't always the
  // same handful of books when the pool is small.
  const centre = median + randInt(rng, 11) - 5;
  const mid = sortedPool.filter(
    (b) => Math.abs(toCents(b.rating) - centre) <= profile.midBand,
  );

  const board: BoardPicker = {
    picked: [],
    genres: new Map(),
    authors: new Set(),
    titles: new Set(),
    ids: new Set(),
  };
  const midCount = BOARD_SIZE - profile.high - profile.low;
  if (!fill(board, shuffled(rng, top), profile.high)) return null;
  if (!fill(board, shuffled(rng, bottom), profile.low)) return null;
  if (!fill(board, shuffled(rng, mid), midCount)) return null;
  return board.picked;
}

// ─────────────────────────────────────────────────────────────────────────────
// Trio analysis
// ─────────────────────────────────────────────────────────────────────────────

export interface TrioAnalysis {
  /** Every trio as index triples into the board, with displayed average. */
  trios: Array<{ idx: [number, number, number]; avg: number }>;
  /** displayed average (cents) → number of trios with that average. */
  histogram: Map<number, number>;
}

export function analyzeTrios(cents: ReadonlyArray<number>): TrioAnalysis {
  const trios: TrioAnalysis["trios"] = [];
  const histogram = new Map<number, number>();
  for (let i = 0; i < cents.length; i++) {
    for (let j = i + 1; j < cents.length; j++) {
      for (let k = j + 1; k < cents.length; k++) {
        const avg = Math.round((cents[i]! + cents[j]! + cents[k]!) / 3);
        trios.push({ idx: [i, j, k], avg });
        histogram.set(avg, (histogram.get(avg) ?? 0) + 1);
      }
    }
  }
  return { trios, histogram };
}

/** Gap (cents) from `avg` to the nearest *other* trio's average. */
export function nearestGap(
  histogram: ReadonlyMap<number, number>,
  avg: number,
): number {
  if ((histogram.get(avg) ?? 0) > 1) return 0;
  let best = Infinity;
  for (const [other, count] of histogram) {
    if (other === avg || count === 0) continue;
    best = Math.min(best, Math.abs(other - avg));
  }
  return best;
}

export function nearMissCount(
  histogram: ReadonlyMap<number, number>,
  avg: number,
  window = NEAR_MISS_WINDOW,
): number {
  let n = 0;
  for (let d = -window; d <= window; d++) {
    if (d === 0) continue;
    n += histogram.get(avg + d) ?? 0;
  }
  return n;
}

// ─────────────────────────────────────────────────────────────────────────────
// Entry point
// ─────────────────────────────────────────────────────────────────────────────

export interface GenerateOptions {
  /** Override the weekday schedule (prototype `?difficulty=` param). */
  difficulty?: Difficulty;
  /** Give up after this many boards. */
  maxAttempts?: number;
}

function pickAnswer(
  rng: Rng,
  board: ReadonlyArray<PuzzleBook>,
  rules: Pick<DifficultyProfile, "minGap" | "nearMiss" | "edge">,
  side: "high" | "low" | "any",
) {
  const cents = board.map((b) => toCents(b.rating));
  const { trios, histogram } = analyzeTrios(cents);
  const ranked = trios.map((t) => t.avg).sort((a, b) => b - a);
  // Averages strictly inside the edge: below the edge-th highest and
  // above the edge-th lowest.
  const ceiling = ranked[rules.edge - 1]!;
  const floor = ranked[ranked.length - rules.edge]!;
  const eligible = trios.filter(({ avg }) => {
    if (histogram.get(avg) !== 1) return false;
    if (avg >= ceiling || avg <= floor) return false;
    if (nearestGap(histogram, avg) < rules.minGap) return false;
    const near = nearMissCount(histogram, avg);
    return near >= rules.nearMiss.min && near <= rules.nearMiss.max;
  });
  if (eligible.length === 0) return null;
  // Uniqueness only happens where averages are sparse: the two tails.
  // Hardcover's high tail is the sparser one, so left alone most answers
  // would be "the three most-loved books". The caller picks a side per
  // puzzle; boards without a candidate on that side are redrawn.
  const median = ranked[Math.floor(ranked.length / 2)]!;
  const pool =
    side === "any"
      ? eligible
      : eligible.filter((t) => t.avg >= median === (side === "high"));
  if (pool.length === 0) return null;
  return {
    answer: pool[randInt(rng, pool.length)]!,
    histogram,
    trios,
    cents,
  };
}

export function generatePuzzle(
  date: string,
  pool: ReadonlyArray<PuzzleBook>,
  options: GenerateOptions = {},
): Puzzle {
  if (!isValidDate(date)) {
    throw new PuzzleGenerationError(`Invalid date: ${date}`);
  }
  if (pool.length < BOARD_SIZE) {
    throw new PuzzleGenerationError(
      `Pool has ${pool.length} books; need at least ${BOARD_SIZE}`,
    );
  }
  const difficulty = options.difficulty ?? difficultyForDate(date);
  const profile = DIFFICULTY[difficulty];
  const rng = mulberry32(
    hashSeed(`tome-daily:${GENERATOR_VERSION}:${date}:${difficulty}`),
  );
  // Sort once, with id as a tiebreak, so pool *order* never matters —
  // only pool *contents*.
  const sortedPool = [...pool].sort(
    (a, b) => a.rating - b.rating || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const maxAttempts = options.maxAttempts ?? 400;
  // Which half of the trio distribution today's answer comes from.
  const side = rng() < 0.5 ? "high" : "low";

  // Strict profile first; if the pool can't satisfy it, keep the board
  // composition but fall back to uniqueness-only. Same RNG stream, so the
  // fallback is just as deterministic.
  for (const relaxed of [false, true]) {
    const rules = relaxed ? { ...profile, ...RELAXED } : profile;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const board = drawBoard(rng, sortedPool, profile);
      if (!board) continue;
      const found = pickAnswer(rng, board, rules, relaxed ? "any" : side);
      if (!found) continue;
      const { answer, histogram, trios, cents } = found;
      const display = shuffled(rng, board);
      const answerIds = answer.idx.map((i) => board[i]!.id) as [
        string,
        string,
        string,
      ];
      return {
        date,
        number: puzzleNumber(date),
        difficulty,
        version: GENERATOR_VERSION,
        targetCents: answer.avg,
        books: display,
        answerIds,
        stats: {
          gapCents: nearestGap(histogram, answer.avg),
          nearMisses: nearMissCount(histogram, answer.avg),
          spreadCents: Math.max(...cents) - Math.min(...cents),
          attempts: attempt,
          rankFromTop: trios.filter((t) => t.avg > answer.avg).length,
          relaxed,
        },
      };
    }
  }
  throw new PuzzleGenerationError(
    `No unique trio for ${date} even after relaxing; is the pool degenerate?`,
  );
}
