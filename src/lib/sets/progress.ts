/**
 * Set completion: how much of a set you hold, in which finishes, and which
 * milestones that unlocks. Pure; any card you own counts (pack pulls,
 * kept puzzle books, Hardcover imports).
 */

import type { Finish } from "@/lib/cards/finish";
import { FINISH_ORDER } from "@/lib/cards/finish";

export const MILESTONES = [25, 50, 75, 100] as const;
export type Milestone = (typeof MILESTONES)[number];

/** What each milestone grants: a bonus pack of the set with a better hit. */
export const MILESTONE_REWARD: Record<
  Milestone,
  { floor: "foil" | "holo" | "mythic"; label: string }
> = {
  25: { floor: "foil", label: "Bonus pack" },
  50: { floor: "holo", label: "Bonus pack · Holo guaranteed" },
  75: { floor: "holo", label: "Bonus pack · Holo guaranteed" },
  100: { floor: "mythic", label: "Complete! Mythic guaranteed" },
};

export interface Completion {
  owned: number;
  total: number;
  /** 0–100, floored, so 100 means every book. */
  percent: number;
  byFinish: Record<Finish, number>;
  reached: Array<Milestone>;
}

export function completion(
  setBookIds: ReadonlyArray<number>,
  owned: ReadonlyMap<number, Finish>,
): Completion {
  const byFinish = Object.fromEntries(
    FINISH_ORDER.map((f) => [f, 0]),
  ) as Record<Finish, number>;
  let n = 0;
  for (const id of new Set(setBookIds)) {
    const f = owned.get(id);
    if (!f) continue;
    n++;
    byFinish[f]++;
  }
  const total = new Set(setBookIds).size;
  const percent = total === 0 ? 0 : Math.floor((n / total) * 100);
  return {
    owned: n,
    total,
    percent,
    byFinish,
    reached: MILESTONES.filter((m) => percent >= m),
  };
}

/** Books still needed for the next milestone (null once complete). */
export function toNextMilestone(c: Completion): {
  milestone: Milestone;
  books: number;
} | null {
  const next = MILESTONES.find((m) => c.percent < m);
  if (!next) return null;
  return {
    milestone: next,
    books: Math.max(1, Math.ceil((next / 100) * c.total) - c.owned),
  };
}
