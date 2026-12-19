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
    answer: "New Moon",
    clues: Array.from({ length: 8 }, (_, i) => ({
      label: "c",
      text: String(i),
    })),
    startClues: START_CLUES,
  };

  it("shows one unbroken run of letter blanks, no word gaps", () => {
    const s = replayWord(puzzle, []);
    expect(s.mask).toEqual(new Array(7).fill(null));
    expect(s.cluesShown).toBe(START_CLUES);
  });

  it("wins on the letters alone: case, spaces and punctuation don't count", () => {
    for (const solve of ["newmoon", "NEW MOON", "New-Moon!"]) {
      const s = replayWord(puzzle, [{ solve }]);
      expect(s.status, solve).toBe("won");
      expect(s.mask.join("")).toBe("NEWMOON");
    }
  });

  it("a wrong guess is a miss, unlocks a clue, and keeps right-position letters", () => {
    const s = replayWord(puzzle, [{ solve: "nebulas" }]);
    expect(s.misses).toBe(1);
    expect(s.cluesShown).toBe(START_CLUES + 1);
    expect(s.results[0]!.matches).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(s.mask.map((c) => c ?? "_").join("")).toBe("NE_____");
  });

  it("ignores repeats and wrong-length guesses without penalty", () => {
    const s = replayWord(puzzle, [
      { solve: "nebulas" },
      { solve: "Nebulas" },
      { solve: "moon" },
    ]);
    expect(s.misses).toBe(1);
    expect(s.results.map((r) => r.repeat)).toEqual([false, true]);
  });

  it(`loses at ${MAX_MISSES} misses, reveals the answer, ignores later moves`, () => {
    const wrong = [
      "aaaaaaa",
      "bbbbbbb",
      "ccccccc",
      "ddddddd",
      "eeeeeee",
      "fffffff",
      "newmoon",
    ];
    const s = replayWord(
      puzzle,
      wrong.map((solve) => ({ solve })),
    );
    expect(s.status).toBe("lost");
    expect(s.results).toHaveLength(MAX_MISSES);
    expect(s.mask.join("")).toBe("NEWMOON");
    expect(s.cluesShown).toBe(puzzle.clues.length);
  });

  it("keeps accents in the revealed letters", () => {
    const s = replayWord({ ...puzzle, answer: "García Márquez" }, [
      { solve: "garciamarquez" },
    ]);
    expect(s.mask.join("")).toBe("GARCÍAMÁRQUEZ");
  });

  it("validates moves", () => {
    expect(parseMove({ solve: " New Moon " })).toEqual({ solve: "New Moon" });
    expect(() => parseMove({ letter: "a" })).toThrow(InvalidMoveError);
    expect(() => parseMove({ solve: "!!" })).toThrow(InvalidMoveError);
    expect(() => parseMove(42)).toThrow(InvalidMoveError);
  });
});
