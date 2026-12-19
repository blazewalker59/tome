import { describe, expect, it } from "vitest";
import type { Puzzle, PuzzleBook } from "@/lib/puzzle/generate";
import {
  InvalidGuessError,
  bandFor,
  evaluateGuess,
  gameStatus,
  replayStatus,
  shareText,
} from "@/lib/puzzle/play";

function book(id: string, rating: number): PuzzleBook {
  return {
    id,
    hardcoverId: 1,
    title: `Title ${id}`,
    authors: [`Author ${id}`],
    coverUrl: null,
    genre: "fantasy",
    rating,
    ratingsCount: 1000,
    year: null,
  };
}

// a+b+c = 4.00+4.20+4.40 → 4.20 target.
const PUZZLE: Pick<Puzzle, "books" | "answerIds" | "targetCents"> = {
  books: [
    book("a", 4.0),
    book("b", 4.2),
    book("c", 4.4),
    book("d", 3.6),
    book("e", 4.7),
    book("f", 3.9),
  ],
  answerIds: ["a", "b", "c"],
  targetCents: 420,
};

describe("evaluateGuess", () => {
  it("solves on the answer trio in any order", () => {
    const g = evaluateGuess(PUZZLE, ["c", "a", "b"], { hints: false });
    expect(g).toMatchObject({
      avgCents: 420,
      deltaCents: 0,
      direction: "exact",
      solved: true,
    });
    expect(g.inAnswer).toBeUndefined();
  });

  it("reports average and direction for a miss", () => {
    // (4.40 + 4.70 + 4.20) / 3 = 4.4333 → 4.43, 23¢ high.
    const high = evaluateGuess(PUZZLE, ["c", "e", "b"], { hints: false });
    expect(high).toMatchObject({
      avgCents: 443,
      deltaCents: 23,
      direction: "high",
      solved: false,
    });
    // (3.60 + 3.90 + 4.00) / 3 = 3.8333 → 3.83, 37¢ low.
    const low = evaluateGuess(PUZZLE, ["d", "f", "a"], { hints: false });
    expect(low).toMatchObject({
      avgCents: 383,
      deltaCents: -37,
      direction: "low",
    });
  });

  it("marks which picks are in the answer only in the hint variant", () => {
    const g = evaluateGuess(PUZZLE, ["a", "d", "c"], { hints: true });
    expect(g.inAnswer).toEqual([true, false, true]);
  });

  it("rejects malformed guesses", () => {
    expect(() => evaluateGuess(PUZZLE, ["a", "b"], { hints: false })).toThrow(
      InvalidGuessError,
    );
    expect(() =>
      evaluateGuess(PUZZLE, ["a", "a", "b"], { hints: false }),
    ).toThrow(InvalidGuessError);
    expect(() =>
      evaluateGuess(PUZZLE, ["a", "b", "zzz"], { hints: false }),
    ).toThrow(InvalidGuessError);
  });
});

describe("game status and the reveal gate", () => {
  const miss = ["d", "e", "f"];
  it("is playing until solved or four misses", () => {
    expect(replayStatus(PUZZLE, [])).toBe("playing");
    expect(replayStatus(PUZZLE, [miss, miss, miss])).toBe("playing");
    expect(replayStatus(PUZZLE, [miss, miss, miss, miss])).toBe("lost");
    expect(replayStatus(PUZZLE, [miss, ["a", "b", "c"]])).toBe("won");
    expect(() => replayStatus(PUZZLE, [miss, miss, miss, miss, miss])).toThrow(
      InvalidGuessError,
    );
  });

  it("gameStatus agrees", () => {
    expect(gameStatus([])).toBe("playing");
  });
});

describe("share text", () => {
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

  it("is spoiler-free and matches the format", () => {
    const guesses = [
      evaluateGuess(PUZZLE, ["c", "e", "b"], { hints: false }), // +23 far, high
      evaluateGuess(PUZZLE, ["a", "f", "b"], { hints: false }), // 4.03 → -17 far, low
      evaluateGuess(PUZZLE, ["a", "b", "c"], { hints: false }),
    ];
    const text = shareText({
      number: 18,
      targetCents: 420,
      guesses,
      hints: false,
    });
    expect(text).toBe(
      ["Tome Daily #18 · ★ 4.20", "🟥⬇️", "🟥⬆️", "🟩🎯", "3/4"].join("\n"),
    );
    expect(text).not.toMatch(/Title|4\.43|4\.03/);
  });

  it("counts answer hits per line with hints, and X/4 on a loss", () => {
    const miss = evaluateGuess(PUZZLE, ["a", "d", "e"], { hints: true }); // 4.10 → -10 near
    const text = shareText({
      number: 2,
      targetCents: 420,
      guesses: [miss, miss, miss, miss],
      hints: true,
    });
    expect(text.split("\n")[1]).toBe("🟧⬆️ 🟢⚫⚫");
    expect(text.endsWith("X/4 · hints")).toBe(true);
  });
});
