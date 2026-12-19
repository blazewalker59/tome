import { describe, expect, it } from "vitest";
import type { BookRow, HardcoverBookRaw } from "@/lib/catalog/hardcover-map";
import {
  assignRarities,
  authorsOf,
  cleanTitle,
  coverOf,
  genreFromTags,
  moodsFromTags,
  normalizeGenre,
  rarityFor,
  rarityThresholds,
  selectPool,
  toBookRow,
} from "@/lib/catalog/hardcover-map";

function raw(over: Partial<HardcoverBookRaw> = {}): HardcoverBookRaw {
  return {
    id: 1,
    title: "Piranesi",
    rating: 4.25,
    ratings_count: 900,
    users_read_count: 4000,
    cached_image: { url: "https://assets.hardcover.app/p.jpg" },
    cached_tags: {
      Genre: [
        { tag: "Fiction", count: 40 },
        { tag: "Fantasy", count: 30 },
      ],
    },
    cached_contributors: [{ author: { name: "Susanna Clarke" } }],
    ...over,
  };
}

describe("genre", () => {
  it("prefers a specific genre over the Fiction umbrella", () => {
    expect(genreFromTags(raw().cached_tags)).toBe("fantasy");
    expect(genreFromTags({ Genre: [{ tag: "Nonfiction", count: 9 }] })).toBe(
      "nonfiction",
    );
    expect(genreFromTags(null)).toBe("fiction");
  });

  it("collapses spelling variants", () => {
    expect(normalizeGenre("Sci-Fi")).toBe("science-fiction");
    expect(normalizeGenre("Science Fiction")).toBe("science-fiction");
    expect(normalizeGenre("Biography")).toBe("memoir");
    expect(normalizeGenre("Underwater Basket Weaving")).toBeNull();
  });
});

describe("moods (per book, from community tags)", () => {
  it("takes the top three by votes, mapped to Tome's words", () => {
    const tags = {
      Mood: [
        { tag: "Reflective", count: 12 },
        { tag: "Dark", count: 30 },
        { tag: "Relaxing", count: 3 },
        { tag: "Mysterious", count: 20 },
      ],
    };
    expect(moodsFromTags(tags)).toEqual(["dark", "mysterious", "reflective"]);
  });

  it("shows nothing rather than guessing from too few votes", () => {
    expect(moodsFromTags({ Mood: [{ tag: "Dark", count: 1 }] })).toEqual([]);
    expect(moodsFromTags(null)).toEqual([]);
  });
});

describe("toBookRow", () => {
  it("maps authors (authors only), cover and stats", () => {
    const row = toBookRow(
      raw({
        cached_contributors: [
          { author: { name: "Susanna Clarke" } },
          { contribution: "Illustrator", author: { name: "Someone Else" } },
        ],
      }),
    )!;
    expect(row).toMatchObject({
      id: 1,
      title: "Piranesi",
      authors: ["Susanna Clarke"],
      authorsText: "susanna clarke",
      genre: "fantasy",
      rating: 4.25,
      ratingsCount: 900,
      readersCount: 4000,
    });
    expect(
      authorsOf({ id: 2, cached_contributors: [{ name: "Plain Name" }] }),
    ).toEqual(["Plain Name"]);
    expect(coverOf({ id: 3, cached_image: "not a url" })).toBeNull();
  });

  it("strips marketing subtitles and rejects untitled rows", () => {
    expect(cleanTitle("It Ends With Us (Special Collector's Edition)")).toBe(
      "It Ends With Us",
    );
    expect(toBookRow(raw({ title: "  " }))).toBeNull();
    expect(toBookRow(raw({ rating: 7 }))!.rating).toBeNull();
  });
});

describe("pool + rarity", () => {
  const row = (
    id: number,
    readers: number,
    over: Partial<BookRow> = {},
  ): BookRow => ({
    ...toBookRow(raw({ id, users_read_count: readers }))!,
    title: `Book ${id}`,
    ...over,
  });

  it("keeps eligible books, one per title+author, most-read wins", () => {
    const pool = selectPool([
      row(1, 100),
      row(2, 900, { title: "Book 1" }),
      row(3, 50, { coverUrl: null }),
      row(4, 50, { ratingsCount: 10 }),
      row(5, 50, { title: "The Complete Series Box Set" }),
      row(6, 50),
    ]);
    expect([...pool].sort()).toEqual([2, 6]);
  });

  it("makes the least-read books the rarest", () => {
    const rows = Array.from({ length: 100 }, (_, i) =>
      row(i + 1, (i + 1) * 100),
    );
    const r = assignRarities(rows);
    expect(r.get(100)).toBe("common"); // most read
    expect(r.get(1)).toBe("legendary"); // least read
    const counts = [...r.values()].reduce<Record<string, number>>(
      (m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }),
      {},
    );
    expect(counts).toEqual({
      common: 45,
      uncommon: 30,
      rare: 15,
      foil: 7,
      legendary: 3,
    });
  });

  it("thresholds place a non-pool book on the same scale", () => {
    const t = rarityThresholds(
      Array.from({ length: 100 }, (_, i) => (i + 1) * 100),
    );
    expect(rarityFor(10_000, t)).toBe("common");
    expect(rarityFor(1, t)).toBe("legendary");
  });
});
