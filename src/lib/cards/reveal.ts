import { FINISH_RANK } from "./finish";
import type { Finish } from "./types";

/**
 * Pure helpers for the pack reveal choreography. Display-only: the order
 * cards are *shown* in never changes what was pulled or what the server
 * recorded.
 */

/**
 * Indices of `items` ordered for the reveal: Standard first, the best
 * finish last, so the pack builds to its hit. Stable within a finish (pull
 * order is preserved), which keeps the sequence deterministic.
 */
export function revealOrder(
  items: ReadonlyArray<{ finish: Finish }>,
): Array<number> {
  return items
    .map((item, index) => ({ index, rank: FINISH_RANK[item.finish] }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((x) => x.index);
}

export type PullCallout = "mythic" | "holo" | null;

/**
 * Which headline a revealed card earns. Foil is common enough (1 in 5, plus
 * the guaranteed hit) that it gets its glint and sparks but no headline.
 */
export function pullCallout(finish: Finish): PullCallout {
  return finish === "holo" || finish === "mythic" ? finish : null;
}
