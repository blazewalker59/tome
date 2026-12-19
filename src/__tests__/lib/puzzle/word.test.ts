import { describe, expect, it } from "vitest";
import fixture from "../../../../fixtures/hardcover-catalog.json";
import type { HardcoverBookRaw } from "@/lib/catalog/hardcover-map";
import type { PuzzleBook, WordPuzzle } from "@/lib/puzzle/types";
import { poolFromRaw } from "@/lib/catalog/pool";
import { addDays } from "@/lib/puzzle/schedule";
import {
  InvalidMoveError,
  MAX_MISSES,
  START_CLUES,
  authorCandidates,
  fold,
  generateAuthorPuzzle,
  generateTitlePuzzle,
  leaks,
  lettersOnly,
  maskWords,
  parseMove,
  replayWord,
  significantWords,
  titleCandidates,
} from "@/lib/puzzle/word";

const POOL = poolFromRaw(fixture.books as Array<HardcoverBookRaw>);
const DATES = Array.from({ length: 60 }, (_, i) => addDays("2026-12-01", i));

function book(
  id: number,
  title: string,
  author: string,
  over: Partial<PuzzleBook> = {},
): PuzzleBook {
  return {
    id,
    title,
    authors: [author],
    coverUrl: null,
    genre: "fantasy",
    rating: 4.1,
    ratingsCount: 500,
    readersCount: 1000 + id,
    year: 2000 + id,
    pages: 300,
    moods: ["dark"],
    description: `${title} is a tale of ships and storms. It goes on.`,
    ...over,
  };
}

function nameWords(p: WordPuzzle): Array<string> {
  return significantWords(p.answer).filter((w) => !["THE", "AND"].includes(w));
}

describe("letters", () => {
  it("folds diacritics and compares letters only", () => {
    expect(fold("García Márquez")).toBe("GARCIA MARQUEZ");
    expect(lettersOnly("J. R. R. Tolkien")).toBe("JRRTOLKIEN");
  });

  it("masks title words in a blurb, whole words only", () => {
    expect(maskWords("The Hobbit begins in a hobbit-hole.", ["HOBBIT"])).toBe(
      "The ▢▢▢▢▢▢ begins in a ▢▢▢▢▢▢-hole.",
    );
    expect(leaks("A Hobbit's tale", ["HOBBIT"])).toBe(true);
    expect(leaks("Hobbiton is near", ["HOBBIT"])).toBe(false);
  });
});

describe("Name the Author", () => {
  it("is deterministic for a date", () => {
    expect(generateAuthorPuzzle("2026-12-22", POOL)).toEqual(
      generateAuthorPuzzle("2026-12-22", POOL),
    );
  });

  it("never lets a clue or title contain the author's name", () => {
    for (const date of DATES) {
      const p = generateAuthorPuzzle(date, POOL);
      for (const c of p.clues)
        expect(leaks(c.text, nameWords(p)), `${date}: ${c.text}`).toBe(false);
    }
  });

  it("skips titles named after the author, and authors left with too few", () => {
    const pool = [
      book(1, "Stephen King's Danse Macabre", "Stephen King"),
      book(2, "The Shining", "Stephen King"),
      book(3, "Misery", "Stephen King"),
      book(4, "King of Thorns", "Mark Lawrence"),
      book(5, "Prince of Thorns", "Mark Lawrence"),
      book(6, "Lawrence and the Sea", "Mark Lawrence"),
    ];
    const cands = authorCandidates(pool);
    const king = cands.find((c) => c.name === "Stephen King")!;
    expect(king.visible.map((b) => b.title)).toEqual(["The Shining", "Misery"]);
    // Mark Lawrence keeps 2 safe titles ("King of Thorns" is fine: the
    // name words are MARK and LAWRENCE).
    expect(cands.find((c) => c.name === "Mark Lawrence")!.visible).toHaveLength(
      2,
    );
  });

  it("orders clues from vague to specific, titles least-read first", () => {
    const pool = [
      book(1, "Obscure One", "Ann Leckie", { readersCount: 10 }),
      book(2, "Famous One", "Ann Leckie", { readersCount: 9000 }),
      book(3, "Middle One", "Ann Leckie", { readersCount: 500 }),
    ];
    const p = generateAuthorPuzzle("2026-12-22", pool);
    expect(p.answer).toBe("Ann Leckie");
    expect(p.clues.map((c) => c.label)).toEqual([
      "Shelf",
      "Career",
      "Readers",
      "Wrote",
      "Wrote",
      "Wrote",
    ]);
    expect(p.clues.slice(3).map((c) => c.text)).toEqual([
      "Obscure One",
      "Middle One",
      "Famous One",
    ]);
  });

  it("avoids recent answers when it can", () => {
    const first = generateAuthorPuzzle("2026-12-22", POOL);
    const next = generateAuthorPuzzle("2026-12-22", POOL, {
      exclude: [first.answer],
    });
    if (authorCandidates(POOL).length > 1)
      expect(next.answer).not.toBe(first.answer);
  });
});

describe("Name the Title", () => {
  it("is deterministic and never leaks a title word into a clue", () => {
    for (const date of DATES) {
      const p = generateTitlePuzzle(date, POOL);
      expect(generateTitlePuzzle(date, POOL)).toEqual(p);
      const words = significantWords(p.answer).filter(
        (w) => !["THE", "AND", "FOR", "WITH", "FROM"].includes(w),
      );
      for (const c of p.clues)
        expect(leaks(c.text, words), `${date}: ${c.text}`).toBe(false);
    }
  });

  it("excludes titles that contain their author's name", () => {
    const pool = [
      book(1, "Stephen King's Danse Macabre", "Stephen King"),
      book(2, "Piranesi", "Susanna Clarke"),
    ];
    expect(titleCandidates(pool).map((b) => b.title)).toEqual(["Piranesi"]);
  });

  it("masks the title inside the description clue", () => {
    const p = generateTitlePuzzle("2026-12-22", [
      book(1, "Seaward Bound", "Ann Leckie", {
        description: "Seaward Bound follows a crew far from home. More.",
      }),
    ]);
    const opens = p.clues.find((c) => c.label === "Opens")!;
    expect(opens.text).toContain("▢");
    expect(opens.text).not.toMatch(/seaward/i);
  });
});

describe("replayWord", () => {
  const puzzle = {
    answer: "Ann Leckie",
    clues: Array.from({ length: 8 }, (_, i) => ({
      label: "c",
      text: String(i),
    })),
    startClues: START_CLUES,
  };

  it("reveals hit letters everywhere and counts misses", () => {
    const s = replayWord(puzzle, [
      { letter: "N" },
      { letter: "Z" },
      { letter: "E" },
    ]);
    expect(s.mask.map((c) => c ?? "_").join("")).toBe("_nn _e___e");
    expect(s.misses).toBe(1);
    expect(s.cluesShown).toBe(START_CLUES + 1);
    expect(s.status).toBe("playing");
  });

  it("ignores repeated letters without penalty", () => {
    const s = replayWord(puzzle, [{ letter: "Z" }, { letter: "Z" }]);
    expect(s.misses).toBe(1);
    expect(s.results[1]!.repeat).toBe(true);
  });

  it("wins on a correct solve, ignoring case, spacing and punctuation", () => {
    const s = replayWord(puzzle, [{ solve: "ann  LECKIE." }]);
    expect(s.status).toBe("won");
    expect(s.mask.every((c) => c !== null)).toBe(true);
  });

  it("wins when every letter is found", () => {
    const s = replayWord(
      puzzle,
      "ANLECKI".split("").map((letter) => ({ letter })),
    );
    expect(s.status).toBe("won");
  });

  it(`loses at ${MAX_MISSES} misses, revealing everything, and ignores later moves`, () => {
    const moves = ["Q", "W", "X", "Z", "V", "J", "A"].map((letter) => ({
      letter,
    }));
    const s = replayWord(puzzle, moves);
    expect(s.status).toBe("lost");
    expect(s.misses).toBe(MAX_MISSES);
    expect(s.results).toHaveLength(MAX_MISSES);
    expect(s.mask.join("")).toBe("Ann Leckie");
    expect(s.cluesShown).toBe(puzzle.clues.length);
  });

  it("a wrong solve costs a miss", () => {
    expect(replayWord(puzzle, [{ solve: "Anne Leckie" }]).misses).toBe(1);
  });

  it("validates moves", () => {
    expect(parseMove({ letter: "a" })).toEqual({ letter: "A" });
    expect(() => parseMove({ letter: "ab" })).toThrow(InvalidMoveError);
    expect(() => parseMove({ solve: "" })).toThrow(InvalidMoveError);
    expect(() => parseMove(42)).toThrow(InvalidMoveError);
  });
});
