import { describe, expect, it } from "vitest";
import {
  ABOUT_MAX,
  HOOK_MAX,
  aboutFrom,
  cleanText,
  hookFrom,
  isReception,
  sentences,
} from "@/lib/catalog/blurb";
import { formatSeries, pickSeries } from "@/lib/catalog/series";

const LEAKY = [
  "The #1 New York Times bestseller, now a major motion picture.",
  '"A dazzling, heartbreaking triumph." —The Guardian',
  "When the last lighthouse keeper on Skerry Island vanishes, his daughter Mara goes looking for him.",
  "Rated 4.31 stars by more than two million readers on Goodreads.",
  "She finds a logbook that records storms that haven't happened yet.",
  "Over 5 million copies sold worldwide!",
  "Winner of the Hugo Award.",
].join("\n"); // publisher copy: praise and puffery sit on their own lines

describe("hook and about", () => {
  it("keep the story and drop reception, ratings and marketing", () => {
    expect(hookFrom(LEAKY)).toBe(
      "When the last lighthouse keeper on Skerry Island vanishes, his daughter Mara goes looking for him.",
    );
    const about = aboutFrom(LEAKY)!;
    expect(about).toContain("logbook");
    for (const leak of [
      /4\.31/,
      /stars by/,
      /goodreads/i,
      /readers/i,
      /bestseller/i,
      /copies/i,
      /award/i,
      /guardian/i,
      /triumph/i,
    ])
      expect(about).not.toMatch(leak);
  });

  it("flags every kind of rating or popularity talk", () => {
    for (const s of [
      "Four and a half stars: 4.5 out of 5.",
      "Rated highly by critics.",
      "Over a million readers can't be wrong.",
      "A Goodreads Choice favourite.",
      "★★★★★ Unforgettable.",
      "Now a Prime Original series.",
      "This story will be available in the complete collection.",
      "Now a major motion picture starring everyone.",
      "3.9/5 on review sites.",
    ])
      expect(isReception(s), s).toBe(true);
    expect(isReception("A girl walks into the sea.")).toBe(false);
  });

  it("trims long hooks at a word boundary with an ellipsis", () => {
    const long =
      "In a city where every citizen is assigned a single colour at birth and must wear nothing else for the rest of their lives, a dyer's apprentice discovers a new one.";
    const hook = hookFrom(long)!;
    expect(hook.length).toBeLessThanOrEqual(HOOK_MAX);
    expect(hook.endsWith("…")).toBe(true);
    expect(hook).not.toMatch(/\s…$/);
    expect(long.startsWith(hook.slice(0, -1))).toBe(true);
  });

  it("doesn't break sentences at initials or titles", () => {
    expect(
      hookFrom(
        "A novella set in the hard-scrabble world of James S. A. Corey's Expanse. More follows.",
        200,
      ),
    ).toBe(
      "A novella set in the hard-scrabble world of James S. A. Corey's Expanse.",
    );
    expect(
      sentences(
        "Mr. Utterson meets Dr. Jekyll at St. Paul's. Then night falls.",
      ),
    ).toEqual([
      "Mr. Utterson meets Dr. Jekyll at St. Paul's.",
      "Then night falls.",
    ]);
  });

  it("prefers narration over an opening line of dialogue", () => {
    expect(
      hookFrom(
        '"From now on, I\'m Alan of Trebond, the younger twin." And so young Alanna begins the journey to knighthood.',
      ),
    ).toBe("And so young Alanna begins the journey to knighthood.");
  });

  it("cleans markdown, links and HTML, and keeps publisher summaries", () => {
    expect(cleanText("A *bold* [link](https://x.test/a) <b>tag</b>")).toBe(
      "A bold link tag",
    );
    expect(
      hookFrom(
        '"A guide to overcoming adversity through the ancient Stoics"--Provided by publisher.',
      ),
    ).toBe("A guide to overcoming adversity through the ancient Stoics.");
  });

  it("bounds the about text and returns null when there's no story", () => {
    const many = Array.from(
      { length: 40 },
      (_, i) => `Chapter ${i} brings a new storm to the island.`,
    ).join(" ");
    expect(aboutFrom(many)!.length).toBeLessThanOrEqual(ABOUT_MAX);
    expect(hookFrom(null)).toBeNull();
    expect(aboutFrom("Contains: [A](https://x) [B](https://y)")).toBeNull();
    expect(hookFrom("Winner of the Booker Prize.")).toBeNull();
  });
});

describe("series", () => {
  it("picks the tightest positioned, non-compilation series", () => {
    expect(
      pickSeries([
        { position: 4, series: { name: "The Cosmere", books_count: 30 } },
        { position: 1, series: { name: "Mistborn", books_count: 7 } },
        {
          position: 1,
          compilation: true,
          series: { name: "Mistborn Boxed", books_count: 2 },
        },
      ]),
    ).toEqual({ name: "Mistborn", position: 1 });
    expect(pickSeries([])).toBeNull();
    expect(
      pickSeries([
        { position: null, series: { name: "Discworld", books_count: 41 } },
      ]),
    ).toEqual({ name: "Discworld", position: null });
  });

  it("formats positions", () => {
    expect(formatSeries({ name: "Mistborn", position: 1 })).toBe("Mistborn #1");
    expect(formatSeries({ name: "Discworld", position: 0.5 })).toBe(
      "Discworld #0.5",
    );
    expect(formatSeries({ name: "Discworld", position: null })).toBe(
      "Discworld",
    );
  });
});
