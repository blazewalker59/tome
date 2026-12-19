import { describe, expect, it } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import fixture from "../../../../fixtures/hardcover-catalog.json";
import type { HardcoverBookRaw } from "@/lib/catalog/hardcover-map";
import type { PuzzleBook, TrioMode, TrioPuzzle } from "@/lib/puzzle/types";
import { poolFromRaw } from "@/lib/catalog/pool";
import { ratingPool } from "@/lib/puzzle/index";
import { addDays } from "@/lib/puzzle/schedule";
import {
  BOARD_SIZE,
  CLOSEST_GAP,
  EXACT_MIN_GAP,
  MAX_PER_GENRE,
  PuzzleGenerationError,
  SET_GAP,
  allTrios,
  generateTrioPuzzle,
  toCents,
} from "@/lib/puzzle/trio";

const POOL = ratingPool(poolFromRaw(fixture.books as Array<HardcoverBookRaw>));
const MODES: ReadonlyArray<TrioMode> = [
  "highest",
  "lowest",
  "middle",
  "closest",
  "exact",
];
const DATES = Array.from({ length: 40 }, (_, i) => addDays("2026-12-01", i));

/**
 * The best answer, recomputed by brute force from the board alone — an
 * independent check on the generator's own bookkeeping. Returns every trio
 * tied for best so the test can assert there is exactly one.
 */
function bestTrios(p: TrioPuzzle): Array<Array<number>> {
  const cents = p.books.map((b) => toCents(b.rating));
  const ids = p.books.map((b) => b.id);
  const desc = [...cents].sort((a, b) => b - a);
  const key = (t: { idx: Array<number> }) =>
    t.idx.map((i) => ids[i]!).sort((a, b) => a - b);
  const trios = allTrios(cents);
  let score: (t: (typeof trios)[0]) => number;
  switch (p.mode) {
    case "highest":
      score = (t) => -t.sum;
      break;
    case "lowest":
      score = (t) => t.sum;
      break;
    case "middle": {
      // The 7th–9th highest, and only if both boundaries are strict.
      if (!(desc[5]! > desc[6]! && desc[8]! > desc[9]!)) return [];
      const lo = desc[8]!;
      const hi = desc[6]!;
      score = (t) =>
        t.idx.every((i) => cents[i]! >= lo && cents[i]! <= hi) ? 0 : 1;
      break;
    }
    case "closest":
      // Minimum total distance; unique exactly when the 3rd-nearest book is
      // strictly nearer than the 4th.
      score = (t) =>
        t.idx.reduce((s, i) => s + Math.abs(cents[i]! - p.targetCents!), 0);
      break;
    case "exact":
      score = (t) => (t.avg === p.targetCents ? 0 : 1);
      break;
  }
  const best = Math.min(...trios.map(score));
  return trios.filter((t) => score(t) === best).map(key);
}

function wellFormed(p: TrioPuzzle) {
  expect(p.books).toHaveLength(BOARD_SIZE);
  expect(new Set(p.books.map((b) => b.id)).size).toBe(BOARD_SIZE);
  expect(new Set(p.books.map((b) => b.title.toLowerCase())).size).toBe(
    BOARD_SIZE,
  );
  expect(new Set(p.books.map((b) => b.authors[0])).size).toBe(BOARD_SIZE);
  const genres = new Map<string, number>();
  for (const b of p.books) genres.set(b.genre, (genres.get(b.genre) ?? 0) + 1);
  expect(Math.max(...genres.values())).toBeLessThanOrEqual(MAX_PER_GENRE);
}

describe.each(MODES)("%s mode on the Hardcover fixture pool", (mode) => {
  it("is deterministic and independent of pool order", () => {
    const a = generateTrioPuzzle("2026-12-18", mode, POOL);
    expect(generateTrioPuzzle("2026-12-18", mode, POOL)).toEqual(a);
    expect(generateTrioPuzzle("2026-12-18", mode, [...POOL].reverse())).toEqual(
      a,
    );
  });

  it("has exactly one best answer, with a real margin, every day", () => {
    for (const date of DATES) {
      const p = generateTrioPuzzle(date, mode, POOL);
      wellFormed(p);
      expect(p.stats.relaxed, `${date} relaxed`).toBe(false);
      const best = bestTrios(p);
      expect(best, `${date} unique`).toHaveLength(1);
      expect(best[0]).toEqual([...p.answerIds].sort((a, b) => a - b));
      const minGap =
        mode === "exact"
          ? EXACT_MIN_GAP
          : mode === "closest"
            ? CLOSEST_GAP
            : SET_GAP[mode];
      expect(p.stats.gapCents, `${date} gap`).toBeGreaterThanOrEqual(minGap);
    }
  });

  it("gives different days different boards", () => {
    const boards = DATES.map((d) =>
      generateTrioPuzzle(d, mode, POOL)
        .books.map((b) => b.id)
        .sort()
        .join(),
    );
    expect(new Set(boards).size).toBe(DATES.length);
  });
});

describe("mode-specific guarantees", () => {
  it("closest targets sit mid-board, not at the extremes", () => {
    for (const date of DATES) {
      const p = generateTrioPuzzle(date, "closest", POOL);
      const sorted = p.books
        .map((b) => toCents(b.rating))
        .sort((a, b) => a - b);
      expect(p.targetCents!).toBeGreaterThanOrEqual(sorted[4]!);
      expect(p.targetCents!).toBeLessThanOrEqual(sorted[10]!);
    }
  });

  it("exact answers come from both tails over time", () => {
    const high = DATES.filter(
      (d) => generateTrioPuzzle(d, "exact", POOL).stats.rankFromTop < 455 / 2,
    ).length;
    expect(high / DATES.length).toBeGreaterThan(0.25);
    expect(high / DATES.length).toBeLessThan(0.75);
  });

  it("never shows the board sorted by rating", () => {
    for (const mode of MODES) {
      const ratings = generateTrioPuzzle("2026-12-20", mode, POOL).books.map(
        (b) => b.rating,
      );
      const asc = [...ratings].sort((a, b) => a - b);
      expect(ratings).not.toEqual(asc);
      expect(ratings).not.toEqual([...asc].reverse());
    }
  });

  it("refuses a pool too small for a board", () => {
    expect(() =>
      generateTrioPuzzle("2026-12-01", "highest", POOL.slice(0, 20)),
    ).toThrow(PuzzleGenerationError);
  });

  it("a demo salt gives a different board for the same date", () => {
    const a = generateTrioPuzzle("2026-12-18", "highest", POOL);
    const b = generateTrioPuzzle("2026-12-18", "highest", POOL, { salt: "x1" });
    expect(b.books.map((x) => x.id)).not.toEqual(a.books.map((x) => x.id));
  });
});

// Synthetic pools: whatever the ratings, the result has one best answer.
const GENRES = [
  "fantasy",
  "romance",
  "science-fiction",
  "literary-fiction",
  "nonfiction",
  "mystery",
];
const poolGen = gen
  .array(gen.int({ min: 280, max: 490 }), { minLength: 40, maxLength: 90 })
  .map((ratings) =>
    ratings.map((cents, i): PuzzleBook => ({
      id: i + 1,
      title: `Book ${i + 1}`,
      authors: [`Author ${i + 1}`],
      coverUrl: null,
      genre: GENRES[i % GENRES.length]!,
      rating: cents / 100,
      ratingsCount: 500,
      readersCount: 1000,
      year: 2000,
      pages: 300,
      moods: [],
      description: null,
    })),
  );

describe("synthetic pools", () => {
  propTest(
    "every mode yields exactly one best trio (or a typed refusal)",
    property(
      poolGen,
      gen.int({ min: 0, max: 3650 }),
      gen.constantFrom(...MODES),
      (pool, day, mode, cx) => {
        let p: TrioPuzzle;
        try {
          p = generateTrioPuzzle(addDays("2026-12-01", day), mode, pool, {
            maxAttempts: 60,
          });
        } catch (err) {
          expect(err).toBeInstanceOf(PuzzleGenerationError);
          cx.collect("refused");
          return;
        }
        cx.collect(p.stats.relaxed ? `${mode}:relaxed` : mode);
        wellFormed(p);
        expect(bestTrios(p)).toHaveLength(1);
      },
    ),
  );
});
