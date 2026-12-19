import { describe, expect, it } from "vitest";
import type { CardData, Finish } from "@/lib/cards/types";
import type { CardSource } from "@/db/schema";
import {
  DEFAULT_QUERY,
  STORAGE_KEY,
  activeFilters,
  applyQuery,
  authorKey,
  clearFilters,
  facetOptions,
  groupCards,
  isDefault,
  loadView,
  parseQuery,
  saveView,
  sortsFor,
  titleKey,
  toSearch,
  toggle,
} from "@/lib/cards/binder-view";

let n = 0;
function card(
  title: string,
  opts: {
    finish?: Finish;
    genre?: string;
    authors?: Array<string>;
    origin?: CardSource;
    acquiredAt?: number;
    boundAt?: number | null;
    rating?: number | null;
  } = {},
): CardData {
  return {
    id: ++n,
    title,
    authors: opts.authors ?? ["Anon"],
    coverUrl: "",
    description: "",
    pageCount: 100,
    publishedYear: 2020,
    genre: opts.genre ?? "fantasy",
    moodTags: [],
    plate: {
      state: "proof",
      readerNumber: null,
      boundAt: opts.boundAt ?? null,
      preTome: false,
      rating: opts.rating ?? null,
      finish: opts.finish ?? "standard",
      polish: 0,
      edge: "none",
      source: "Pack",
      origin: opts.origin ?? "pack",
      acquiredAt: opts.acquiredAt ?? 0,
    },
  };
}

const CARDS = [
  card("The Hobbit", {
    finish: "holo",
    genre: "fantasy",
    authors: ["J.R.R. Tolkien"],
    origin: "import",
    acquiredAt: 1,
  }),
  card("A Wizard of Earthsea", {
    finish: "mythic",
    genre: "fantasy",
    authors: ["Ursula K. Le Guin"],
    origin: "pack",
    acquiredAt: 3,
  }),
  card("Dune", {
    finish: "standard",
    genre: "science-fiction",
    authors: ["Frank Herbert"],
    origin: "daily",
    acquiredAt: 5,
  }),
  card("Good Omens", {
    finish: "foil",
    genre: "fantasy",
    authors: ["Terry Pratchett", "Neil Gaiman"],
    origin: "pack",
    acquiredAt: 4,
  }),
  card("Neuromancer", {
    finish: "holo",
    genre: "science-fiction",
    authors: ["William Gibson"],
    origin: "pack",
    acquiredAt: 2,
  }),
];
const titles = (cs: Array<CardData>) => cs.map((c) => c.title);

describe("sorting", () => {
  it("defaults to most recent first", () => {
    expect(titles(applyQuery(CARDS, DEFAULT_QUERY, "unread"))).toEqual([
      "Dune",
      "Good Omens",
      "A Wizard of Earthsea",
      "Neuromancer",
      "The Hobbit",
    ]);
  });

  it("finish: rarest first, then by title", () => {
    expect(
      titles(applyQuery(CARDS, { ...DEFAULT_QUERY, sort: "finish" }, "unread")),
    ).toEqual([
      "A Wizard of Earthsea",
      "The Hobbit",
      "Neuromancer",
      "Good Omens",
      "Dune",
    ]);
  });

  it("title ignores a leading article", () => {
    expect(titleKey("The Hobbit")).toBe("hobbit");
    expect(
      titles(applyQuery(CARDS, { ...DEFAULT_QUERY, sort: "title" }, "unread")),
    ).toEqual([
      "Dune",
      "Good Omens",
      "The Hobbit",
      "Neuromancer",
      "A Wizard of Earthsea",
    ]);
  });

  it("author sorts by surname, keeping particles", () => {
    expect(authorKey("Ursula K. Le Guin")).toBe("le guin ursula k.");
    expect(
      titles(applyQuery(CARDS, { ...DEFAULT_QUERY, sort: "author" }, "unread")),
    ).toEqual([
      "Neuromancer",
      "Dune",
      "A Wizard of Earthsea",
      "Good Omens",
      "The Hobbit",
    ]);
  });

  it("recent on the Read shelf means recently read", () => {
    const read = [
      card("Old", { boundAt: 10, acquiredAt: 99 }),
      card("New", { boundAt: 20, acquiredAt: 1 }),
    ];
    expect(titles(applyQuery(read, DEFAULT_QUERY, "read"))).toEqual([
      "New",
      "Old",
    ]);
  });

  it("my rating is only offered where ratings exist, and unrated sinks", () => {
    expect(sortsFor("read")).toContain("rating");
    expect(sortsFor("unread")).not.toContain("rating");
    const read = [
      card("Meh", { rating: 3 }),
      card("Unrated"),
      card("Loved", { rating: 5 }),
    ];
    expect(
      titles(applyQuery(read, { ...DEFAULT_QUERY, sort: "rating" }, "read")),
    ).toEqual(["Loved", "Meh", "Unrated"]);
    // Asking for rating on a shelf without it falls back to recent
    expect(
      applyQuery(CARDS, { ...DEFAULT_QUERY, sort: "rating" }, "unread")[0]!
        .title,
    ).toBe("Dune");
  });

  it("groups into finish sections only when sorted by finish", () => {
    const sorted = applyQuery(
      CARDS,
      { ...DEFAULT_QUERY, sort: "finish" },
      "unread",
    );
    expect(
      groupCards(sorted, "finish").map((g) => [g.label, g.cards.length]),
    ).toEqual([
      ["Mythic", 1],
      ["Holo", 2],
      ["Foil", 1],
      ["Standard", 1],
    ]);
    expect(groupCards(sorted, "title")).toHaveLength(1);
  });
});

describe("filtering", () => {
  it("multi-select within a facet is OR, across facets is AND", () => {
    let q = toggle(DEFAULT_QUERY, "finish", "holo");
    q = toggle(q, "finish", "mythic");
    expect(titles(applyQuery(CARDS, q, "unread")).sort()).toEqual([
      "A Wizard of Earthsea",
      "Neuromancer",
      "The Hobbit",
    ]);
    q = toggle(q, "genre", "science-fiction");
    expect(titles(applyQuery(CARDS, q, "unread"))).toEqual(["Neuromancer"]);
  });

  it("an author filter matches co-authored books", () => {
    expect(
      titles(
        applyQuery(
          CARDS,
          toggle(DEFAULT_QUERY, "author", "Neil Gaiman"),
          "unread",
        ),
      ),
    ).toEqual(["Good Omens"]);
  });

  it("filters by where the card came from", () => {
    expect(
      titles(
        applyQuery(CARDS, toggle(DEFAULT_QUERY, "source", "import"), "unread"),
      ),
    ).toEqual(["The Hobbit"]);
  });

  it("toggling twice turns a value off; clear drops filters but keeps the sort", () => {
    const q = toggle(
      toggle(DEFAULT_QUERY, "genre", "fantasy"),
      "genre",
      "fantasy",
    );
    expect(q.genre).toEqual([]);
    const busy = {
      ...toggle(DEFAULT_QUERY, "genre", "fantasy"),
      sort: "title" as const,
    };
    expect(activeFilters(busy)).toBe(1);
    expect(clearFilters(busy)).toEqual({ ...DEFAULT_QUERY, sort: "title" });
  });
});

describe("facet options", () => {
  it("come from the cards you own, with counts", () => {
    const genres = facetOptions(CARDS, DEFAULT_QUERY, "genre");
    expect(genres.map((o) => [o.label, o.count])).toEqual([
      ["Fantasy", 3],
      ["Science Fiction", 2],
    ]);
  });

  it("count with the other facets applied, so no chip leads to nothing", () => {
    const q = toggle(DEFAULT_QUERY, "genre", "science-fiction");
    const finishes = facetOptions(CARDS, q, "finish");
    expect(finishes.map((o) => [o.value, o.count])).toEqual([
      ["holo", 1],
      ["standard", 1],
    ]);
  });

  it("keep a selected value listed at zero so it can be turned off", () => {
    let q = toggle(DEFAULT_QUERY, "author", "Frank Herbert");
    q = toggle(q, "genre", "fantasy");
    const authors = facetOptions(CARDS, q, "author");
    expect(authors.find((o) => o.value === "Frank Herbert")).toMatchObject({
      on: true,
    });
  });

  it("finish options run rarest first", () => {
    expect(
      facetOptions(CARDS, DEFAULT_QUERY, "finish").map((o) => o.value),
    ).toEqual(["mythic", "holo", "foil", "standard"]);
  });
});

describe("set filter", () => {
  const inSet = (c: CardData, slug: string, name: string): CardData => ({
    ...c,
    set: { slug, code: "XX", name, number: 1, total: 10 },
  });
  const withSets = [
    inSet(CARDS[0]!, "classics", "Classics"),
    inSet(CARDS[1]!, "modern-fantasy", "Modern Fantasy"),
    CARDS[2]!,
  ];

  it("filters to a set and labels options with the set's name", () => {
    expect(
      applyQuery(
        withSets,
        toggle(DEFAULT_QUERY, "set", "classics"),
        "unread",
      ).map((c) => c.id),
    ).toEqual([CARDS[0]!.id]);
    expect(
      facetOptions(withSets, DEFAULT_QUERY, "set")
        .map((o) => o.label)
        .sort(),
    ).toEqual(["Classics", "Modern Fantasy"]);
  });

  it("round-trips through the URL", () => {
    const q = toggle(DEFAULT_QUERY, "set", "classics");
    expect(parseQuery(toSearch(q) as Record<string, unknown>)).toEqual(q);
  });
});

describe("URL and storage", () => {
  it("round-trips through search params, omitting defaults", () => {
    expect(toSearch(DEFAULT_QUERY)).toEqual({});
    const q = {
      ...toggle(
        toggle(DEFAULT_QUERY, "finish", "holo"),
        "author",
        "Ursula K. Le Guin",
      ),
      sort: "title" as const,
    };
    expect(parseQuery(toSearch(q) as Record<string, unknown>)).toEqual(q);
  });

  it("drops junk and accepts single values", () => {
    expect(
      parseQuery({
        sort: "nope",
        finish: ["mythical", "holo"],
        source: "pack",
        genre: "",
      }),
    ).toEqual({
      ...DEFAULT_QUERY,
      finish: ["holo"],
      source: ["pack"],
    });
    expect(isDefault(parseQuery({}))).toBe(true);
  });

  it("persists the last view in storage and restores it", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    };
    const query = {
      ...toggle(DEFAULT_QUERY, "genre", "fantasy"),
      sort: "finish" as const,
    };
    saveView(storage, { tab: "unread", query });
    expect(mem.has(STORAGE_KEY)).toBe(true);
    expect(loadView(storage)).toEqual({ tab: "unread", query });
  });

  it("survives broken or missing storage", () => {
    expect(loadView({ getItem: () => "{not json" })).toBeNull();
    expect(loadView(null)).toBeNull();
    expect(() =>
      saveView(
        {
          setItem: () => {
            throw new Error("quota");
          },
        },
        { tab: "read", query: DEFAULT_QUERY },
      ),
    ).not.toThrow();
  });
});
