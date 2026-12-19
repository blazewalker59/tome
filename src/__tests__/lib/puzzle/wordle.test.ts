import { describe, expect, it } from "vitest";
import { letterStates, replayWord, scoreGuess } from "@/lib/puzzle/word";

const G = "correct";
const Y = "present";
const X = "absent";

describe("scoreGuess: Wordle rules on a letters-only run", () => {
  it("all right is all green", () => {
    expect(scoreGuess("NEWMOON", "NEWMOON")).toEqual(Array(7).fill(G));
  });

  it("right letters in the wrong places are yellow", () => {
    // NEWMOON is N E W M O O N; MOONNEW uses every letter, none in place
    expect(scoreGuess("MOONNEW", "NEWMOON")).toEqual(Array(7).fill(Y));
  });

  it("greens claim their copies first, so extra copies go grey", () => {
    // Two Ns in the answer, both placed by the guess: the other five are grey
    expect(scoreGuess("NNNNNNN", "NEWMOON")).toEqual([G, X, X, X, X, X, G]);
    // Two Os, both in place
    expect(scoreGuess("OOOOOOO", "NEWMOON")).toEqual([X, X, X, X, G, G, X]);
  });

  it("yellows are limited by the copies left over", () => {
    // NEWMOON has one E (position 2). Three Es, none in place: only the
    // first is yellow, the rest grey.
    expect(scoreGuess("XXEXEXE", "NEWMOON")).toEqual([X, X, Y, X, X, X, X]);
  });

  it("a green beats an earlier yellow for the same letter", () => {
    // ABBEY has two Bs, both matched in place by the guess's 2nd and 3rd
    // letters, so the guess's first B has no copy left and is grey (not yellow).
    expect(scoreGuess("BBBXX", "ABBEY")).toEqual([X, G, G, X, X]);
  });

  it("handles a long multi-word name as one run", () => {
    // DAVIDSEDARIS vs SEDARISDAVID
    const marks = scoreGuess("SEDARISDAVID", "DAVIDSEDARIS");
    expect(marks.filter((m) => m === X)).toHaveLength(0);
  });
});

describe("replayWord carries marks; the keyboard keeps the best state", () => {
  const puzzle = { answer: "New Moon", clues: [], startClues: 0 };

  it("every result has one mark per letter", () => {
    const s = replayWord(puzzle, [{ solve: "moon new" }, { solve: "newmoon" }]);
    expect(s.results[0]!.marks).toEqual(Array(7).fill(Y));
    expect(s.results[1]!.marks).toEqual(Array(7).fill(G));
    expect(s.status).toBe("won");
  });

  it("letter states upgrade grey → yellow → green, never down", () => {
    const s = replayWord(puzzle, [
      { solve: "moonnew" }, // all yellow
      { solve: "nxxxxxx" }, // N green at 1, X grey
    ]);
    const k = letterStates(s.results);
    expect(k.N).toBe(G);
    expect(k.M).toBe(Y);
    expect(k.X).toBe(X);
  });

  it("ignores results saved before marks existed", () => {
    expect(letterStates([{ letters: "ABC" } as never])).toEqual({});
  });
});
