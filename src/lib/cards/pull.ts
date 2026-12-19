/**
 * Pack pulls. Pure: the server passes the candidate pool and a seeded RNG.
 *
 * A pack is 5 distinct books drawn WITHOUT replacement, weighted toward rarer
 * books (fewer Hardcover readers), from pool books the player doesn't
 * already hold. Packs are for discovery, so there are no duplicates to
 * convert into anything: no shards, no second currency.
 */

import type { Rarity } from "@/db/schema";
import type { Rng } from "@/lib/puzzle/rng";

export const PACK_SIZE = 5;

/** Relative pull weight per rarity (a Mythic is 8× as likely as a Common). */
export const PULL_WEIGHTS: Record<Rarity, number> = {
  common: 1,
  uncommon: 1.5,
  rare: 2.5,
  foil: 4,
  legendary: 8,
};

export interface Candidate {
  id: number;
  rarity: Rarity;
}

/** Weighted sample of up to `count` distinct ids. */
export function samplePack(
  candidates: ReadonlyArray<Candidate>,
  rng: Rng,
  count = PACK_SIZE,
): Array<number> {
  // Stable order so the same RNG stream always gives the same pack.
  const pool = [...candidates].sort((a, b) => a.id - b.id);
  const out: Array<number> = [];
  while (out.length < count && pool.length > 0) {
    const total = pool.reduce((s, c) => s + PULL_WEIGHTS[c.rarity], 0);
    let target = rng() * total;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      target -= PULL_WEIGHTS[pool[i]!.rarity];
      if (target < 0) {
        idx = i;
        break;
      }
    }
    out.push(pool[idx]!.id);
    pool.splice(idx, 1);
  }
  return out;
}
