import { describe, expect, it } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import type { Candidate } from "@/lib/cards/pull";
import type { Rarity } from "@/db/schema";
import { PACK_SIZE, PULL_WEIGHTS, samplePack } from "@/lib/cards/pull";
import { mulberry32 } from "@/lib/puzzle/rng";

const RARITIES: ReadonlyArray<Rarity> = [
  "common",
  "uncommon",
  "rare",
  "foil",
  "legendary",
];

const candidatesGen = gen
  .array(gen.constantFrom(...RARITIES), { minLength: 0, maxLength: 30 })
  .map((rs) => rs.map((rarity, i): Candidate => ({ id: i + 1, rarity })));

describe("samplePack", () => {
  propTest(
    "returns min(count, pool) distinct ids, all from the pool",
    property(
      candidatesGen,
      gen.int({ min: 0, max: 10_000 }),
      (cands, seed, cx) => {
        cx.collect(cands.length < PACK_SIZE ? "short pool" : "full pack");
        const ids = samplePack(cands, mulberry32(seed));
        expect(ids).toHaveLength(Math.min(PACK_SIZE, cands.length));
        expect(new Set(ids).size).toBe(ids.length);
        const pool = new Set(cands.map((c) => c.id));
        for (const id of ids) expect(pool.has(id)).toBe(true);
      },
    ),
  );

  it("is deterministic for a seed and independent of candidate order", () => {
    const cands = RARITIES.flatMap((rarity, r) =>
      Array.from({ length: 6 }, (_, i): Candidate => ({
        id: r * 10 + i,
        rarity,
      })),
    );
    const a = samplePack(cands, mulberry32(42));
    expect(samplePack([...cands].reverse(), mulberry32(42))).toEqual(a);
  });

  it("favours rarer books in proportion to the weights", () => {
    const cands: Array<Candidate> = [
      ...Array.from({ length: 50 }, (_, i): Candidate => ({
        id: i,
        rarity: "common",
      })),
      ...Array.from({ length: 50 }, (_, i): Candidate => ({
        id: 100 + i,
        rarity: "legendary",
      })),
    ];
    const rng = mulberry32(7);
    let legendary = 0;
    for (let i = 0; i < 400; i++) {
      legendary += samplePack(cands, rng, 1).filter((id) => id >= 100).length;
    }
    // Expected share 8/9 ≈ 0.89.
    const share = legendary / 400;
    expect(share).toBeGreaterThan(0.8);
    expect(
      PULL_WEIGHTS.legendary / (PULL_WEIGHTS.legendary + PULL_WEIGHTS.common),
    ).toBeCloseTo(0.889, 2);
  });
});
