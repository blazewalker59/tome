import { describe, expect, it } from "vitest";
import type { TrioResult } from "@/lib/puzzle/play";
import {
  carryOver,
  restoreSelection,
  ruledOut,
  trioKey,
} from "@/lib/puzzle/selection";

function result(
  ids: [number, number, number],
  extra: Partial<TrioResult> = {},
): TrioResult {
  return {
    ids,
    avgCents: 400,
    solved: false,
    correct: 1,
    deltaCents: null,
    direction: null,
    ...extra,
  };
}

describe("carry-over after a guess", () => {
  it("keeps the whole trio when the feedback doesn't say which pick is wrong", () => {
    expect(carryOver([result([1, 2, 3], { correct: 1 })])).toEqual([1, 2, 3]);
    expect(carryOver([result([1, 2, 3], { correct: 2 })])).toEqual([1, 2, 3]);
    // exact / closest: only "too high / too low"
    expect(
      carryOver([
        result([4, 5, 6], {
          correct: null,
          deltaCents: 12,
          direction: "high",
        }),
      ]),
    ).toEqual([4, 5, 6]);
  });

  it("drops all three on 0 of 3 right", () => {
    expect(carryOver([result([1, 2, 3], { correct: 0 })])).toEqual([]);
  });

  it("with hints, keeps only the picks marked in the answer", () => {
    expect(
      carryOver([
        result([1, 2, 3], { correct: 2, inAnswer: [true, false, true] }),
      ]),
    ).toEqual([1, 3]);
    // exact mode with hints: correct is null, flags still decide
    expect(
      carryOver([
        result([7, 8, 9], {
          correct: null,
          direction: "low",
          deltaCents: -5,
          inAnswer: [false, true, false],
        }),
      ]),
    ).toEqual([8]);
  });

  it("also drops a book an EARLIER guess ruled out", () => {
    const results = [
      result([1, 2, 3], { correct: 0 }),
      result([1, 4, 5], { correct: 1 }), // re-picked 1 anyway
    ];
    expect(ruledOut(results)).toEqual(new Set([1, 2, 3]));
    expect(carryOver(results)).toEqual([4, 5]);
  });

  it("nothing carries after a solve or before any guess", () => {
    expect(carryOver([])).toEqual([]);
    expect(
      carryOver([result([1, 2, 3], { solved: true, correct: 3 })]),
    ).toEqual([]);
  });
});

describe("restoring the selection", () => {
  const board = [1, 2, 3, 4, 5, 6];

  it("a saved draft wins (mid-swap survives a reload)", () => {
    expect(restoreSelection([2, 6], [result([1, 2, 3])], board)).toEqual([
      2, 6,
    ]);
    expect(restoreSelection([], [result([1, 2, 3])], board)).toEqual([]);
  });

  it("without a draft, derives the carry-over from the moves", () => {
    expect(restoreSelection(undefined, [result([1, 2, 3])], board)).toEqual([
      1, 2, 3,
    ]);
  });

  it("sanitises: board ids only, distinct, at most three", () => {
    expect(restoreSelection([9, "x", 2, 2, 3, 4, 5, null], [], board)).toEqual([
      2, 3, 4,
    ]);
  });

  it("a repeat guess is spotted in any order", () => {
    expect(trioKey([3, 1, 2])).toBe(trioKey([1, 2, 3]));
    expect(trioKey([10, 9, 100])).toBe("9|10|100"); // numeric, not string, sort
  });
});
