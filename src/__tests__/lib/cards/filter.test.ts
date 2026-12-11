import { describe, expect, it } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import type { CardData, Rarity } from "@/lib/cards/types";
import type { GroupBy, SortMode } from "@/lib/cards/filter";
import {
  filterCards,
  groupByGenre,
  groupCards,
  rarityCounts,
  sortCards,
  uniqueGenres,
  uniqueMoods,
} from "@/lib/cards/filter";

const cards: Array<CardData> = [
  {
    id: "c1",
    title: "Beach Read",
    authors: ["Emily Henry"],
    coverUrl: "x",
    description: "",
    pageCount: 100,
    publishedYear: 2020,
    genre: "romance",
    rarity: "common",
    moodTags: ["cozy", "romantic"],
  },
  {
    id: "c2",
    title: "A Brief History of Time",
    authors: ["Stephen Hawking"],
    coverUrl: "x",
    description: "",
    pageCount: 200,
    publishedYear: 1988,
    genre: "science",
    rarity: "rare",
    moodTags: ["dense"],
  },
  {
    id: "c3",
    title: "Devotions",
    authors: ["Mary Oliver"],
    coverUrl: "x",
    description: "",
    pageCount: 300,
    publishedYear: 2017,
    genre: "poetry",
    rarity: "legendary",
    moodTags: ["meditative", "natural"],
  },
  {
    id: "c4",
    title: "Watchmen",
    authors: ["Alan Moore"],
    coverUrl: "x",
    description: "",
    pageCount: 416,
    publishedYear: 1987,
    genre: "graphic-novel",
    rarity: "foil",
    moodTags: ["dark", "political"],
  },
  {
    id: "c5",
    title: "Cozy Mystery",
    authors: ["Anonymous"],
    coverUrl: "x",
    description: "",
    pageCount: 220,
    publishedYear: 2021,
    genre: "romance",
    rarity: "uncommon",
    moodTags: ["cozy"],
  },
];

describe("filterCards", () => {
  it("filters by genre", () => {
    const result = filterCards(cards, { genres: new Set(["romance"]) });
    expect(result.map((c) => c.id)).toEqual(["c1", "c5"]);
  });

  it("filters by rarity (multiple)", () => {
    const result = filterCards(cards, {
      rarities: new Set(["legendary", "foil"]),
    });
    expect(result.map((c) => c.id).sort()).toEqual(["c3", "c4"]);
  });

  it("filters by mood (any-match)", () => {
    const result = filterCards(cards, { moods: new Set(["cozy"]) });
    expect(result.map((c) => c.id).sort()).toEqual(["c1", "c5"]);
  });

  it("AND-combines filter dimensions", () => {
    const result = filterCards(cards, {
      genres: new Set(["romance"]),
      rarities: new Set(["common"]),
    });
    expect(result.map((c) => c.id)).toEqual(["c1"]);
  });

  it("does case-insensitive substring search on title and author", () => {
    expect(filterCards(cards, { search: "MARY" }).map((c) => c.id)).toEqual([
      "c3",
    ]);
    expect(filterCards(cards, { search: "cozy" }).map((c) => c.id)).toEqual([
      "c5",
    ]);
  });
});

describe("groupByGenre", () => {
  it("groups by genre, ordered by descending count then alphabetically", () => {
    const result = groupByGenre(cards);
    // romance has 2; the rest have 1 → romance first, then alpha order.
    expect(result.map((g) => g.genre)).toEqual([
      "romance",
      "graphic-novel",
      "poetry",
      "science",
    ]);
    expect(result[0].cards.map((c) => c.id)).toEqual(["c1", "c5"]);
  });

  it("only includes genres present in the input", () => {
    const onlyPoetry = cards.filter((c) => c.genre === "poetry");
    const result = groupByGenre(onlyPoetry);
    expect(result.map((g) => g.genre)).toEqual(["poetry"]);
  });
});

describe("groupCards", () => {
  it("returns a single 'all' bucket for view=all", () => {
    const result = groupCards(cards, "all");
    expect(result).toHaveLength(1);
    expect(result[0].key).toBe("all");
    expect(result[0].cards).toHaveLength(cards.length);
  });

  it("groups by rarity in legendary→common order, omitting empty buckets", () => {
    // Every rarity has exactly one card in the fixture, so expect all 5
    // in the canonical order.
    const result = groupCards(cards, "rarity");
    expect(result.map((g) => g.label)).toEqual([
      "Mythic",
      "Holo Foil",
      "Rare",
      "Uncommon",
      "Common",
    ]);
    // Restrict to two rarities to verify empty buckets are dropped.
    const subset = cards.filter(
      (c) => c.rarity === "common" || c.rarity === "legendary",
    );
    const trimmed = groupCards(subset, "rarity");
    expect(trimmed.map((g) => g.label)).toEqual(["Mythic", "Common"]);
  });

  it("groups by genre with count-desc ordering and Title-Case labels", () => {
    const result = groupCards(cards, "genre");
    expect(result.map((g) => g.label)).toEqual([
      "Romance",
      "Graphic Novel",
      "Poetry",
      "Science",
    ]);
    expect(result[0].cards.map((c) => c.id)).toEqual(["c1", "c5"]);
  });

  it("groups by author, duplicating books under every co-author", () => {
    const coAuthored: Array<CardData> = [
      ...cards,
      {
        id: "c6",
        title: "Good Omens",
        authors: ["Neil Gaiman", "Terry Pratchett"],
        coverUrl: "x",
        description: "",
        pageCount: 400,
        publishedYear: 1990,
        genre: "fantasy",
        rarity: "rare",
        moodTags: ["funny"],
      },
    ];
    const result = groupCards(coAuthored, "author");
    const byLabel = new Map(result.map((g) => [g.label, g]));
    // Good Omens must appear under both authors.
    expect(byLabel.get("Neil Gaiman")?.cards.map((c) => c.id)).toEqual(["c6"]);
    expect(byLabel.get("Terry Pratchett")?.cards.map((c) => c.id)).toEqual([
      "c6",
    ]);
    // Every other card still appears exactly once.
    expect(byLabel.get("Emily Henry")?.cards.map((c) => c.id)).toEqual(["c1"]);
  });

  it("groups by pack using the acquisition map, falling back to label key when packId is missing", () => {
    const acquisitions = new Map<
      string,
      { packId: string | null; packName: string }
    >([
      ["c1", { packId: "p1", packName: "Editorial Pack" }],
      ["c2", { packId: "p1", packName: "Editorial Pack" }],
      ["c3", { packId: "p2", packName: "Starter 2025" }],
      // c4, c5 deliberately absent — they should cluster in "Other pulls".
    ]);
    const result = groupCards(cards, "pack", { acquisitions });
    const byLabel = new Map(result.map((g) => [g.label, g]));
    expect(
      byLabel
        .get("Editorial Pack")
        ?.cards.map((c) => c.id)
        .sort(),
    ).toEqual(["c1", "c2"]);
    expect(byLabel.get("Starter 2025")?.cards.map((c) => c.id)).toEqual(["c3"]);
    expect(
      byLabel
        .get("Other pulls")
        ?.cards.map((c) => c.id)
        .sort(),
    ).toEqual(["c4", "c5"]);
  });
});

describe("uniqueMoods", () => {
  it("returns a deduplicated, alphabetized list of mood tags", () => {
    expect(uniqueMoods(cards)).toEqual([
      "cozy",
      "dark",
      "dense",
      "meditative",
      "natural",
      "political",
      "romantic",
    ]);
  });
});

describe("uniqueGenres", () => {
  it("returns a deduplicated, alphabetized list of genres", () => {
    expect(uniqueGenres(cards)).toEqual([
      "graphic-novel",
      "poetry",
      "romance",
      "science",
    ]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Properties: the rules the collection view relies on, for any small deck.
// ─────────────────────────────────────────────────────────────────────────────

const RARITIES: ReadonlyArray<Rarity> = [
  "common",
  "uncommon",
  "rare",
  "foil",
  "legendary",
];
const RANK: Record<Rarity, number> = {
  legendary: 0,
  foil: 1,
  rare: 2,
  uncommon: 3,
  common: 4,
};

/** 0..8 cards with unique ids; titles/authors/genres drawn from tiny sets
 *  (including case variants) so ties and collisions happen. */
const deckGen = gen
  .array(
    gen.record({
      title: gen.constantFrom("Alpha", "alpha", "Beta", "Gamma"),
      authors: gen.uniqueArray(gen.constantFrom("Ann", "Bo", "Cy"), {
        maxLength: 2,
      }),
      genre: gen.constantFrom("fantasy", "science-fiction", "unknown"),
      rarity: gen.constantFrom(...RARITIES),
      moodTags: gen.uniqueArray(gen.constantFrom("cozy", "dark"), {
        maxLength: 2,
      }),
      acquired: gen.int({ min: 0, max: 3 }),
      pack: gen.constantFrom("p1", "p2", null),
    }),
    { maxLength: 8 },
  )
  .map((rows) =>
    rows.map((r, i) => ({
      card: {
        id: `c${i}`,
        title: r.title,
        authors: r.authors,
        coverUrl: "x",
        description: "",
        pageCount: 1,
        publishedYear: 2000,
        genre: r.genre,
        rarity: r.rarity,
        moodTags: r.moodTags,
      } satisfies CardData,
      acquired: r.acquired,
      pack: r.pack,
    })),
  );

const ids = (cs: ReadonlyArray<CardData>) => cs.map((c) => c.id).sort();

/** Is `a` allowed before `b` under `mode`? (The documented order, pairwise.) */
function inOrder(
  mode: SortMode,
  a: CardData,
  b: CardData,
  at: ReadonlyMap<string, number>,
): boolean {
  const title = a.title.localeCompare(b.title);
  switch (mode) {
    case "title":
      return title <= 0;
    case "author": {
      const au = (a.authors[0] ?? "").localeCompare(b.authors[0] ?? "");
      return au < 0 || (au === 0 && title <= 0);
    }
    case "rarity": {
      const r = RANK[a.rarity] - RANK[b.rarity];
      return r < 0 || (r === 0 && title <= 0);
    }
    case "newest": {
      const t = (at.get(b.id) ?? 0) - (at.get(a.id) ?? 0);
      return t < 0 || (t === 0 && title <= 0);
    }
  }
}

describe("collection properties", () => {
  propTest(
    "sortCards is an ordered permutation of its input and leaves the input alone",
    property(
      deckGen,
      gen.constantFrom<SortMode>("title", "author", "rarity", "newest"),
      (deck, mode, cx) => {
        cx.collect(mode);
        const input = deck.map((d) => d.card);
        const before = input.map((c) => c.id);
        const acquiredAt = new Map(deck.map((d) => [d.card.id, d.acquired]));
        const sorted = sortCards(input, mode, { acquiredAt });
        expect(ids(sorted), "permutation").toEqual(ids(input));
        for (let i = 1; i < sorted.length; i++) {
          expect(
            inOrder(mode, sorted[i - 1], sorted[i], acquiredAt),
            "ordered-by-mode",
          ).toBe(true);
        }
        expect(
          input.map((c) => c.id),
          "input-not-mutated",
        ).toEqual(before);
      },
    ),
  );

  propTest(
    "groupCards partitions the deck (authors: once per co-author), largest group first",
    property(
      deckGen,
      gen.constantFrom<GroupBy>("all", "pack", "author", "rarity", "genre"),
      (deck, groupBy, cx) => {
        cx.collect(groupBy);
        const input = deck.map((d) => d.card);
        const acquisitions = new Map(
          deck.map((d) => [
            d.card.id,
            { packId: d.pack, packName: d.pack ?? "Other pulls" },
          ]),
        );
        const groups = groupCards(input, groupBy, { acquisitions });
        const keys = groups.map((g) => g.key);
        expect(new Set(keys).size, "unique-keys").toBe(keys.length);
        if (groupBy !== "all") {
          for (const g of groups) {
            expect(g.cards.length, "no-empty-groups").toBeGreaterThan(0);
          }
        }
        const placed = groups.flatMap((g) => g.cards);
        if (groupBy === "author") {
          for (const c of input) {
            expect(
              placed.filter((p) => p.id === c.id).length,
              "once-per-author",
            ).toBe(Math.max(1, c.authors.length));
          }
        } else {
          expect(ids(placed), "partition").toEqual(ids(input));
        }
        if (groupBy !== "rarity" && groupBy !== "all") {
          for (let i = 1; i < groups.length; i++) {
            expect(groups[i].cards.length, "largest-first").toBeLessThanOrEqual(
              groups[i - 1].cards.length,
            );
          }
        }
      },
    ),
  );

  propTest(
    "filterCards: an empty filter is the identity; a rarity filter keeps exactly those rarities, in order",
    property(
      deckGen,
      gen.uniqueArray(gen.constantFrom(...RARITIES), { maxLength: 3 }),
      (deck, picked, cx) => {
        cx.collect(picked.length === 0 ? "no-rarity-filter" : "rarity-filter");
        const input = deck.map((d) => d.card);
        expect(filterCards(input, {}), "empty-filter-identity").toEqual(input);
        expect(
          filterCards(input, {
            genres: new Set(),
            rarities: new Set(),
            moods: new Set(),
            search: "  ",
          }),
          "empty-sets-identity",
        ).toEqual(input);
        if (picked.length > 0) {
          const set = new Set(picked);
          expect(
            filterCards(input, { rarities: set }),
            "rarity-filter",
          ).toEqual(input.filter((c) => set.has(c.rarity)));
        }
      },
    ),
  );

  propTest(
    "rarityCounts sums to the deck size and matches the rarity groups",
    property(deckGen, (deck) => {
      const input = deck.map((d) => d.card);
      const counts = rarityCounts(input);
      expect(
        Object.values(counts).reduce((a, b) => a + b, 0),
        "sums-to-length",
      ).toBe(input.length);
      for (const g of groupCards(input, "rarity")) {
        const r = g.key.replace(/^rarity:/, "") as Rarity;
        expect(counts[r], "matches-rarity-group").toBe(g.cards.length);
      }
    }),
  );
});
