import { describe, expect, it } from "vitest";
import type { PuzzleSnapshot, RawCandidate } from "@/lib/puzzle/snapshot";
import {
  authorsFromContributions,
  buildSnapshotBooks,
  genreFromTags,
  normalizeGenre,
} from "@/lib/puzzle/snapshot";
import snapshotJson from "@/server/puzzle/snapshot.json";

const snapshot = snapshotJson as PuzzleSnapshot;

function raw(over: Partial<RawCandidate>): RawCandidate {
  return {
    hardcoverId: 1,
    title: "A Book",
    authors: ["Someone"],
    coverUrl: "https://assets.hardcover.app/x.jpg",
    genre: "fantasy",
    rating: 4.123456,
    ratingsCount: 500,
    year: 2020,
    ...over,
  };
}

describe("genre normalisation", () => {
  it("collapses catalog spelling variants", () => {
    expect(normalizeGenre("sci-fi")).toBe("science-fiction");
    expect(normalizeGenre("Science Fiction")).toBe("science-fiction");
    expect(normalizeGenre("Biography")).toBe("memoir");
    expect(normalizeGenre("")).toBe("literary-fiction");
  });

  it("prefers a specific Hardcover genre tag over Fiction/Nonfiction", () => {
    expect(
      genreFromTags({ Genre: [{ tag: "Fiction" }, { tag: "Fantasy" }] }),
    ).toBe("fantasy");
    expect(genreFromTags({ Genre: [{ tag: "Nonfiction" }] })).toBe(
      "nonfiction",
    );
    expect(genreFromTags(null)).toBe("literary-fiction");
  });

  it("keeps only author contributions", () => {
    expect(
      authorsFromContributions([
        { contribution: null, author: { name: "Writer" } },
        { contribution: "Translator", author: { name: "Translator Person" } },
        { contribution: "Author", author: { name: " Co Writer " } },
      ]),
    ).toEqual(["Writer", "Co Writer"]);
  });
});

describe("buildSnapshotBooks", () => {
  it("filters thin, uncovered and unrated books", () => {
    const out = buildSnapshotBooks([
      raw({ hardcoverId: 1 }),
      raw({ hardcoverId: 2, title: "Few", ratingsCount: 99 }),
      raw({ hardcoverId: 3, title: "No cover", coverUrl: null }),
      raw({ hardcoverId: 4, title: "No rating", rating: null }),
      raw({ hardcoverId: 5, title: "Box", rating: "4.5" }),
      raw({ hardcoverId: 6, title: "The Trilogy Box Set" }),
    ]);
    expect(out.map((b) => b.hardcoverId)).toEqual([1, 5]);
    expect(out[0]).toMatchObject({ id: "hc:1", rating: 4.1235 });
  });

  it("dedupes title+author, keeping the most-rated edition", () => {
    const out = buildSnapshotBooks([
      raw({
        hardcoverId: 10,
        title: "Dune",
        authors: ["Frank Herbert"],
        ratingsCount: 200,
      }),
      raw({
        hardcoverId: 11,
        title: "Dune!",
        authors: ["Frank Herbert"],
        ratingsCount: 9000,
      }),
    ]);
    expect(out.map((b) => b.hardcoverId)).toEqual([11]);
  });
});

describe("committed snapshot", () => {
  it("only holds books whose averages are meaningful", () => {
    expect(snapshot.books.length).toBeGreaterThanOrEqual(50);
    for (const b of snapshot.books) {
      expect(b.ratingsCount).toBeGreaterThanOrEqual(snapshot.minRatings);
      expect(b.rating).toBeGreaterThan(0);
      expect(b.rating).toBeLessThanOrEqual(5);
      expect(b.coverUrl).toBeTruthy();
      expect(b.id).toBe(`hc:${b.hardcoverId}`);
    }
    expect(new Set(snapshot.books.map((b) => b.id)).size).toBe(
      snapshot.books.length,
    );
  });

  it("carries Hardcover attribution", () => {
    expect(snapshot.attribution).toMatch(/Hardcover/);
  });
});
