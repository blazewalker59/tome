import { describe, expect, it } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import type { PoolEntry } from "@/lib/cards/pull";
import type { Rarity } from "@/lib/cards/rarity";
import {
  DEFAULT_PULL_COUNT,
  PULL_WEIGHTS,
  applyRip,
  pullPack,
} from "@/lib/cards/pull";
import { classifyRip } from "@/lib/cards/classify-rip";

/**
 * Tiny seeded RNG (mulberry32). We don't care about cryptographic quality —
 * we only need a deterministic, well-distributed stream so test assertions
 * are stable across runs.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RARITIES: ReadonlyArray<Rarity> = [
  "common",
  "uncommon",
  "rare",
  "foil",
  "legendary",
];
const BOOK_IDS = ["b1", "b2", "b3", "b4", "b5"] as const;

/** A pool of 1..6 entries over a few book ids, so repeats are common. */
const poolGen = gen.array(
  gen.record({
    bookId: gen.constantFrom(...BOOK_IDS),
    rarity: gen.constantFrom(...RARITIES),
  }),
  { minLength: 1, maxLength: 6 },
);
/** Pull lists over the same small id set: in-rip repeats happen often. */
const pullsGen = gen.array(
  gen.record({
    bookId: gen.constantFrom(...BOOK_IDS),
    rarity: gen.constantFrom(...RARITIES),
  }),
  { maxLength: 8 },
);
const ownedGen = gen
  .uniqueArray(gen.constantFrom(...BOOK_IDS), { maxLength: 5 })
  .map((ids) => new Set<string>(ids));

describe("pullPack", () => {
  propTest(
    "pullPack returns `count` pulls, each an entry of the pool",
    property(
      poolGen,
      gen.int({ min: -1, max: 8 }),
      gen.int({ min: 0, max: 1000 }),
      (pool, count, seed, cx) => {
        cx.collect(
          count <= 0 ? "count<=0" : pool.length === 1 ? "solo" : "many",
        );
        const pulls = pullPack({ pool, count, rng: mulberry32(seed) });
        expect(pulls, "pull-count").toHaveLength(Math.max(count, 0));
        for (const pull of pulls) {
          // Membership as a pair: a pull carries the rarity of the entry it
          // came from, never a rarity the pool doesn't hold for that book.
          expect(
            pool.some(
              (e) => e.bookId === pull.bookId && e.rarity === pull.rarity,
            ),
            "pull-from-pool",
          ).toBe(true);
        }
      },
    ),
  );

  propTest(
    "pullPack is a pure function of the rng seed",
    property(
      poolGen,
      gen.int({ min: 0, max: 8 }),
      gen.int({ min: 0, max: 1000 }),
      (pool, count, seed) => {
        expect(
          pullPack({ pool, count, rng: mulberry32(seed) }),
          "same-seed-same-pulls",
        ).toEqual(pullPack({ pool, count, rng: mulberry32(seed) }));
      },
    ),
  );

  it("pulls the default of 5 cards", () => {
    const pool: Array<PoolEntry> = [{ bookId: "solo", rarity: "rare" }];
    expect(pullPack({ pool, rng: mulberry32(1) })).toHaveLength(
      DEFAULT_PULL_COUNT,
    );
  });

  it("throws on an empty pool", () => {
    expect(() => pullPack({ pool: [], rng: mulberry32(1) })).toThrow();
  });

  it("biases pulls toward higher-rarity cards (legendary outdraws common per-slot)", () => {
    // Two cards, equal slot count, but one is common and one is legendary.
    // Over many trials, the legendary should appear ~PULL_WEIGHTS.legendary
    // times more often than the common.
    const pool: Array<PoolEntry> = [
      { bookId: "c", rarity: "common" },
      { bookId: "L", rarity: "legendary" },
    ];
    const rng = mulberry32(7);
    const trials = 5000;
    let common = 0;
    let legendary = 0;
    for (let i = 0; i < trials; i++) {
      const [pull] = pullPack({ pool, count: 1, rng });
      if (pull.bookId === "c") common++;
      else legendary++;
    }
    const expectedRatio = PULL_WEIGHTS.legendary / PULL_WEIGHTS.common; // 8
    const actualRatio = legendary / common;
    // Allow a generous tolerance for sample variance.
    expect(actualRatio).toBeGreaterThan(expectedRatio * 0.75);
    expect(actualRatio).toBeLessThan(expectedRatio * 1.25);
  });

  it("does NOT erase pool composition: 99 commons + 1 legendary still pulls mostly commons", () => {
    const pool: Array<PoolEntry> = [];
    for (let i = 0; i < 99; i++) {
      pool.push({ bookId: `c${i}`, rarity: "common" });
    }
    pool.push({ bookId: "L", rarity: "legendary" });

    const rng = mulberry32(11);
    const trials = 2000;
    let legendary = 0;
    for (let i = 0; i < trials; i++) {
      const [pull] = pullPack({ pool, count: 1, rng });
      if (pull.bookId === "L") legendary++;
    }
    // Expected legendary share: 8 / (99 + 8) ≈ 7.5%.
    const share = legendary / trials;
    expect(share).toBeGreaterThan(0.04);
    expect(share).toBeLessThan(0.12);
  });
});

describe("applyRip", () => {
  propTest(
    "applyRip splits pulls into first-time-new and duplicates, refunding each duplicate",
    property(
      pullsGen,
      ownedGen,
      gen.int({ min: 0, max: 10 }),
      (pulls, owned, shardsPerDupe, cx) => {
        const out = applyRip({ pulls, ownedBookIds: owned, shardsPerDupe });
        cx.collect(
          out.duplicates.length === 0
            ? "no-dupes"
            : out.newCards.length === 0
              ? "all-dupes"
              : "mixed",
        );
        expect(out.pulls, "pulls-preserved").toEqual(pulls);
        expect(
          out.newCards.length + out.duplicates.length,
          "partition-size",
        ).toBe(pulls.length);
        const newIds = out.newCards.map((c) => c.bookId);
        expect(new Set(newIds).size, "new-cards-distinct").toBe(newIds.length);
        for (const id of newIds) {
          expect(owned.has(id), "new-card-not-owned").toBe(false);
        }
        // Every distinct unowned book pulled becomes exactly one new card.
        const unownedPulled = new Set(
          pulls.map((p) => p.bookId).filter((id) => !owned.has(id)),
        );
        expect(new Set(newIds), "every-unowned-book-is-new").toEqual(
          unownedPulled,
        );
        expect(out.shardsEarned, "refund-per-dupe").toBe(
          out.duplicates.length * shardsPerDupe,
        );
      },
    ),
  );

  propTest(
    "classifyRip agrees with applyRip on the same pulls",
    property(pullsGen, ownedGen, (pulls, owned) => {
      const ids = pulls.map((p) => p.bookId);
      const classified = classifyRip(ids, owned);
      const applied = applyRip({
        pulls,
        ownedBookIds: owned,
        shardsPerDupe: 5,
      });
      expect(classified.newBookIds, "same-new").toEqual(
        applied.newCards.map((c) => c.bookId),
      );
      expect(classified.duplicateBookIds, "same-dupes").toEqual(
        applied.duplicates.map((c) => c.bookId),
      );
    }),
  );
});
