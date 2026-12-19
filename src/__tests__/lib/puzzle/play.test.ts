import { describe, expect, it } from "vitest";
import type { PuzzleBook, TrioMode, TrioPuzzle } from "@/lib/puzzle/types";
import {
  InvalidGuessError,
  bandFor,
  evaluateTrio,
  replayTrio,
  shareHeader,
  trioShareText,
  trioStatus,
  wordShareText,
} from "@/lib/puzzle/play";
import { replayWord } from "@/lib/puzzle/word";

function book(id: number, rating: number): PuzzleBook {
  return {
    id,
    title: `Title ${id}`,
    authors: [`Author ${id}`],
    coverUrl: null,
    genre: "fantasy",
    rating,
    ratingsCount: 1000,
    readersCount: 1000,
    year: null,
    pages: null,
    moods: [],
    description: null,
  };
}

const BOOKS = [
  book(1, 4.0),
  book(2, 4.2),
  book(3, 4.4),
  book(4, 3.6),
  book(5, 4.7),
  book(6, 3.9),
];

function puzzle(
  mode: TrioMode,
  answerIds: [number, number, number],
  targetCents: number | null = null,
) {
  return { mode, books: BOOKS, answerIds, targetCents } satisfies Pick<
    TrioPuzzle,
    "mode" | "books" | "answerIds" | "targetCents"
  >;
}

describe("evaluateTrio", () => {
  it("set modes report how many picks are right, not which", () => {
    const p = puzzle("highest", [5, 3, 2]);
    const r = evaluateTrio(p, [5, 1, 4], { hints: false });
    expect(r).toMatchObject({
      correct: 1,
      solved: false,
      deltaCents: null,
      direction: null,
    });
    expect(r.inAnswer).toBeUndefined();
    expect(evaluateTrio(p, [2, 3, 5], { hints: false }).solved).toBe(true);
  });

  it("closest also reports the average's distance from its target", () => {
    const r = evaluateTrio(puzzle("closest", [1, 2, 6], 405), [1, 2, 3], {
      hints: false,
    });
    expect(r.correct).toBe(2);
    expect(r.deltaCents).toBe(420 - 405);
  });

  it("exact reports average, distance and direction (no count)", () => {
    const p = puzzle("exact", [1, 2, 3], 420);
    expect(evaluateTrio(p, [3, 5, 2], { hints: false })).toMatchObject({
      avgCents: 443,
      deltaCents: 23,
      direction: "high",
      correct: null,
    });
    expect(evaluateTrio(p, [4, 6, 1], { hints: false })).toMatchObject({
      avgCents: 383,
      direction: "low",
    });
    expect(evaluateTrio(p, [3, 1, 2], { hints: false })).toMatchObject({
      solved: true,
      direction: "exact",
    });
  });

  it("hint variant marks which picks are in the answer", () => {
    expect(
      evaluateTrio(puzzle("lowest", [4, 6, 1]), [4, 2, 1], { hints: true })
        .inAnswer,
    ).toEqual([true, false, true]);
  });

  it("rejects malformed guesses", () => {
    const p = puzzle("highest", [5, 3, 2]);
    expect(() => evaluateTrio(p, [1, 2], { hints: false })).toThrow(
      InvalidGuessError,
    );
    expect(() => evaluateTrio(p, [1, 1, 2], { hints: false })).toThrow(
      InvalidGuessError,
    );
    expect(() => evaluateTrio(p, [1, 2, 99], { hints: false })).toThrow(
      InvalidGuessError,
    );
  });
});

describe("replayTrio / status", () => {
  const p = puzzle("highest", [5, 3, 2]);
  const miss = [4, 6, 1];
  it("is playing until solved or four misses, and ignores moves after the end", () => {
    expect(
      trioStatus(replayTrio(p, [miss, miss, miss], { hints: false })),
    ).toBe("playing");
    expect(
      trioStatus(replayTrio(p, [miss, miss, miss, miss], { hints: false })),
    ).toBe("lost");
    const won = replayTrio(p, [miss, [5, 3, 2], miss], { hints: false });
    expect(trioStatus(won)).toBe("won");
    expect(won).toHaveLength(2);
    expect(() =>
      replayTrio(p, [miss, miss, miss, miss, miss], { hints: false }),
    ).toThrow(InvalidGuessError);
  });
});

describe("share strings", () => {
  it("bands closeness", () => {
    expect([0, 3, -5, 6, -15, 16].map(bandFor)).toEqual([
      "exact",
      "close",
      "close",
      "near",
      "near",
      "far",
    ]);
  });

  it("names the mode in the header, with the target only where one is shown", () => {
    expect(shareHeader(19, "highest", null)).toBe(
      "Tome Daily #19 · Highest ⬆️",
    );
    expect(shareHeader(20, "closest", 412)).toBe(
      "Tome Daily #20 · Closest ★4.12 📍",
    );
    expect(shareHeader(21, "author", null)).toBe(
      "Tome Daily #21 · Name the Author ✍️",
    );
  });

  it("set modes share counts as squares, never titles or averages", () => {
    const p = puzzle("highest", [5, 3, 2]);
    const results = replayTrio(
      p,
      [
        [5, 1, 4],
        [5, 3, 1],
        [5, 3, 2],
      ],
      { hints: false },
    );
    const text = trioShareText({
      number: 19,
      mode: "highest",
      targetCents: null,
      results,
      hints: false,
    });
    expect(text).toBe(
      ["Tome Daily #19 · Highest ⬆️", "🟩⬛⬛", "🟩🟩⬛", "🟩🟩🟩", "3/4"].join(
        "\n",
      ),
    );
    expect(text).not.toMatch(/Title|4\.\d\d/);
  });

  it("exact shares closeness and direction, X/4 on a loss", () => {
    const p = puzzle("exact", [1, 2, 3], 420);
    const results = replayTrio(
      p,
      [
        [3, 5, 2],
        [4, 6, 1],
        [4, 6, 2],
        [4, 6, 5],
      ],
      { hints: true },
    );
    const text = trioShareText({
      number: 23,
      mode: "exact",
      targetCents: 420,
      results,
      hints: true,
    });
    expect(text.split("\n")).toEqual([
      "Tome Daily #23 · Exact ★4.20 🎯",
      "🟥⬇️",
      "🟥⬆️",
      "🟥⬆️",
      "🟧⬆️",
      "X/4 · hints",
    ]);
  });

  it("word modes share one Wordle row per guess, colours only", () => {
    const state = replayWord(
      { answer: "Ann Leckie", clues: [], startClues: 0 },
      // ANNLECKIE: E/K swapped, then solved
      [{ solve: "annlekcie" }, { solve: "Ann Leckie" }],
    );
    const text = wordShareText({ number: 22, mode: "author", state });
    expect(text.split("\n")).toEqual([
      "Tome Daily #22 · Name the Author ✍️",
      "🟩🟩🟩🟩🟩🟨🟨🟩🟩",
      "🟩🟩🟩🟩🟩🟩🟩🟩🟩",
      "1/6 misses",
    ]);
    // Spoiler-free: no letters of the answer anywhere in the share.
    expect(text.replace(/Tome Daily.*\n/, "")).not.toMatch(/[A-Z]{2}/);
    // High contrast swaps the colours.
    expect(
      wordShareText({
        number: 22,
        mode: "author",
        state,
        highContrast: true,
      }).split("\n")[1],
    ).toBe("🟧🟧🟧🟧🟧🟦🟦🟧🟧");
  });
});
