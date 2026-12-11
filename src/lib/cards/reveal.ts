import type { Rarity } from "./types";

/**
 * Pure helpers for the pack-rip reveal choreography. Display-only: the order
 * cards are *shown* in never changes what was pulled or what the server
 * records (that's `pullPack` + `recordRipFn`, untouched).
 */

const RANK: Record<Rarity, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  foil: 3,
  legendary: 4,
};

/**
 * Indices of `items` ordered for the reveal: most common first, rarest last,
 * so the pack builds to its best card. Stable within a tier (pull order is
 * preserved), which keeps the sequence deterministic for a given rip.
 */
export function revealOrder(
  items: ReadonlyArray<{ rarity: Rarity }>,
): Array<number> {
  return items
    .map((item, index) => ({ index, rank: RANK[item.rarity] }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((x) => x.index);
}

/**
 * Per-pull duplicate flags, aligned with the pull order. Mirrors the rule in
 * `applyRip`: a pull is a duplicate when the book was owned before the rip
 * OR already appeared earlier in this same rip.
 */
export function duplicateFlags(
  bookIds: ReadonlyArray<string>,
  ownedBookIds: ReadonlySet<string>,
): Array<boolean> {
  const seen = new Set<string>();
  return bookIds.map((id) => {
    const dupe = ownedBookIds.has(id) || seen.has(id);
    seen.add(id);
    return dupe;
  });
}

export type PullCallout = "mythic" | "holo" | "rare" | null;

/** Which "big moment" a revealed card earns, if any. */
export function pullCallout(rarity: Rarity): PullCallout {
  if (rarity === "legendary") return "mythic";
  if (rarity === "foil") return "holo";
  if (rarity === "rare") return "rare";
  return null;
}
