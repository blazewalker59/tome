import { describe, expect, it } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import type { Difficulty, Puzzle, PuzzleBook } from "@/lib/puzzle/generate";
import {
  BOARD_SIZE,
  DIFFICULTY,
  MAX_PER_GENRE,
  PuzzleGenerationError,
  analyzeTrios,
  difficultyForDate,
  generatePuzzle,
  isValidDate,
  puzzleNumber,
  toCents,
} from "@/lib/puzzle/generate";
import snapshot from "@/server/puzzle/snapshot.json";

const POOL = snapshot.books as Array<PuzzleBook>;
const DIFFS: ReadonlyArray<Difficulty> = ["easy", "medium", "hard"];

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const DATES = Array.from({ length: 60 }, (_, i) => addDays("2026-12-01", i));

/** Brute force, independent of the generator's own bookkeeping. */
function triosHittingTarget(p: Puzzle): Array<Array<string>> {
  const hits: Array<Array<string>> = [];
  const b = p.books;
  for (let i = 0; i < b.length; i++)
    for (let j = i + 1; j < b.length; j++)
      for (let k = j + 1; k < b.length; k++) {
        const sum =
          toCents(b[i]!.rating) + toCents(b[j]!.rating) + toCents(b[k]!.rating);
        if (Math.round(sum / 3) === p.targetCents)
          hits.push([b[i]!.id, b[j]!.id, b[k]!.id]);
      }
  return hits;
}

function expectWellFormed(p: Puzzle) {
  expect(p.books, "board-size").toHaveLength(BOARD_SIZE);
  const ids = p.books.map((b) => b.id);
  expect(new Set(ids).size, "unique-ids").toBe(BOARD_SIZE);
  const titles = p.books.map((b) => b.title.toLowerCase());
  expect(new Set(titles).size, "unique-titles").toBe(BOARD_SIZE);
  const hits = triosHittingTarget(p);
  expect(hits, "exactly-one-trio").toHaveLength(1);
  expect([...hits[0]!].sort(), "answer-is-that-trio").toEqual(
    [...p.answerIds].sort(),
  );
}

describe("generatePuzzle on the committed Hardcover snapshot", () => {
  it("is deterministic for a date, and independent of pool order", () => {
    const a = generatePuzzle("2026-12-18", POOL);
    const b = generatePuzzle("2026-12-18", POOL);
    const c = generatePuzzle("2026-12-18", [...POOL].reverse());
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it("gives different days different boards", () => {
    const boards = DATES.map((d) =>
      generatePuzzle(d, POOL)
        .books.map((b) => b.id)
        .sort()
        .join(),
    );
    expect(new Set(boards).size).toBe(DATES.length);
  });

  it.each(DIFFS)(
    "%s: every day has exactly one answer trio, within bounds",
    (difficulty) => {
      const profile = DIFFICULTY[difficulty];
      for (const date of DATES.slice(0, 30)) {
        const p = generatePuzzle(date, POOL, { difficulty });
        expectWellFormed(p);
        expect(p.difficulty).toBe(difficulty);
        expect(p.stats.relaxed, `${date} relaxed`).toBe(false);
        expect(p.stats.gapCents).toBeGreaterThanOrEqual(profile.minGap);
        expect(p.stats.nearMisses).toBeGreaterThanOrEqual(profile.nearMiss.min);
        expect(p.stats.nearMisses).toBeLessThanOrEqual(profile.nearMiss.max);
        // Never one of the `edge` most extreme trios.
        expect(p.stats.rankFromTop).toBeGreaterThanOrEqual(profile.edge);
        expect(455 - 1 - p.stats.rankFromTop).toBeGreaterThanOrEqual(
          profile.edge,
        );
        const genres = new Map<string, number>();
        for (const b of p.books)
          genres.set(b.genre, (genres.get(b.genre) ?? 0) + 1);
        expect(Math.max(...genres.values())).toBeLessThanOrEqual(MAX_PER_GENRE);
        expect(genres.size).toBeGreaterThanOrEqual(4);
      }
    },
  );

  it("orders difficulty: near-miss density rises easy → medium → hard", () => {
    const medianNear = (difficulty: Difficulty) => {
      const xs = DATES.slice(0, 30)
        .map((d) => generatePuzzle(d, POOL, { difficulty }).stats.nearMisses)
        .sort((a, b) => a - b);
      return xs[15]!;
    };
    const [e, m, h] = DIFFS.map(medianNear);
    expect(e).toBeLessThan(m!);
    expect(m).toBeLessThan(h!);
  });

  it("balances answers between the high and low tails", () => {
    // Left alone, uniqueness pushes most answers to "the three most-loved
    // books". The generator picks a side per day instead.
    const high = DATES.filter(
      (d) => generatePuzzle(d, POOL).stats.rankFromTop < 455 / 2,
    ).length;
    expect(high / DATES.length).toBeGreaterThan(0.3);
    expect(high / DATES.length).toBeLessThan(0.7);
  });

  it("never shows the board sorted by rating", () => {
    for (const date of DATES.slice(0, 20)) {
      const ratings = generatePuzzle(date, POOL).books.map((b) => b.rating);
      const asc = [...ratings].sort((a, b) => a - b);
      expect(ratings).not.toEqual(asc);
      expect(ratings).not.toEqual([...asc].reverse());
    }
  });
});

describe("schedule and dates", () => {
  it("ramps difficulty through the week", () => {
    // 2026-12-14 is a Monday.
    const week = Array.from({ length: 7 }, (_, i) =>
      difficultyForDate(addDays("2026-12-14", i)),
    );
    expect(week).toEqual([
      "easy",
      "easy",
      "medium",
      "medium",
      "hard",
      "hard",
      "medium",
    ]);
  });

  it("numbers puzzles from the epoch", () => {
    expect(puzzleNumber("2026-12-01")).toBe(1);
    expect(puzzleNumber("2026-12-18")).toBe(18);
    expect(puzzleNumber("2027-01-01")).toBe(32);
  });

  it("validates dates strictly", () => {
    expect(isValidDate("2026-02-29")).toBe(false);
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("2026-1-01")).toBe(false);
    expect(() => generatePuzzle("2026-13-01", POOL)).toThrow(
      PuzzleGenerationError,
    );
    expect(() => generatePuzzle("2026-12-01", POOL.slice(0, 10))).toThrow(
      PuzzleGenerationError,
    );
  });
});

describe("trio arithmetic", () => {
  it("counts all C(15,3) trios and never rounds a tie", () => {
    const cents = Array.from({ length: 15 }, (_, i) => 350 + i * 7);
    const { trios, histogram } = analyzeTrios(cents);
    expect(trios).toHaveLength(455);
    expect([...histogram.values()].reduce((a, b) => a + b, 0)).toBe(455);
    // A sum mod 3 is 0, 1 or 2 → the fraction is 0, ⅓, ⅔: never .5.
    for (const { idx } of trios) {
      const s = idx.reduce((a, i) => a + cents[i]!, 0);
      expect(Math.abs(((s / 3) % 1) - 0.5)).toBeGreaterThan(0.1);
    }
  });
});

// Synthetic pools: whatever the ratings, a generated puzzle has exactly one
// answer trio and a well-formed board. (Bounds may relax on odd pools;
// uniqueness never does.)
const GENRES = [
  "fantasy",
  "romance",
  "science-fiction",
  "literary-fiction",
  "nonfiction",
  "mystery",
];
const poolGen = gen
  .array(gen.int({ min: 300, max: 480 }), { minLength: 40, maxLength: 80 })
  .map((ratings) =>
    ratings.map((cents, i): PuzzleBook => ({
      id: `hc:${i + 1}`,
      hardcoverId: i + 1,
      title: `Book ${i + 1}`,
      authors: [`Author ${i + 1}`],
      coverUrl: "https://example.test/c.jpg",
      genre: GENRES[i % GENRES.length]!,
      rating: cents / 100,
      ratingsCount: 500,
      year: 2000,
    })),
  );

describe("generatePuzzle on synthetic pools", () => {
  propTest(
    "always yields exactly one answer trio",
    property(
      poolGen,
      gen.int({ min: 0, max: 3650 }),
      gen.constantFrom(...DIFFS),
      (pool, dayOffset, difficulty, cx) => {
        let p: Puzzle;
        try {
          p = generatePuzzle(addDays("2026-12-01", dayOffset), pool, {
            difficulty,
            maxAttempts: 60,
          });
        } catch (err) {
          // Only a degenerate pool may fail, and only with the typed error.
          expect(err).toBeInstanceOf(PuzzleGenerationError);
          cx.collect("no-unique-trio");
          return;
        }
        cx.collect(p.stats.relaxed ? "relaxed" : difficulty);
        expectWellFormed(p);
      },
    ),
  );
});
