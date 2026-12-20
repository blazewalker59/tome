/**
 * The rating board's selection between guesses. After a guess the trio
 * stays selected, so the player only swaps the books they want to change.
 *
 * Books the feedback has unambiguously ruled out are dropped instead:
 *   - hints on: each pick is marked in/out, so the "out" picks go
 *   - "0 of 3 right" (set modes): all three are out
 * Anything else ("1 of 3 right", "too high ↓ 0.12") doesn't say WHICH pick
 * is wrong, so the whole trio carries over and the player decides.
 */

import type { TrioResult } from "@/lib/puzzle/play";

/** Book ids the feedback so far proves are not in the answer. */
export function ruledOut(results: ReadonlyArray<TrioResult>): Set<number> {
  const out = new Set<number>();
  for (const r of results) {
    if (r.inAnswer) r.ids.forEach((id, i) => !r.inAnswer![i] && out.add(id));
    else if (r.correct === 0) r.ids.forEach((id) => out.add(id));
  }
  return out;
}

/** What stays selected after `results` (the latest guess last). */
export function carryOver(results: ReadonlyArray<TrioResult>): Array<number> {
  const last = results.at(-1);
  if (!last || last.solved) return [];
  const out = ruledOut(results);
  return last.ids.filter((id) => !out.has(id));
}

/**
 * The selection to show on load: the saved draft if there is one (it may
 * be mid-edit), else what the last guess carries over. Always ≤ 3 distinct
 * ids that are on this board.
 */
export function restoreSelection(
  saved: ReadonlyArray<unknown> | undefined,
  results: ReadonlyArray<TrioResult>,
  boardIds: ReadonlyArray<number>,
): Array<number> {
  const board = new Set(boardIds);
  const source = Array.isArray(saved) ? saved : carryOver(results);
  const ids: Array<number> = [];
  for (const x of source)
    if (
      typeof x === "number" &&
      board.has(x) &&
      !ids.includes(x) &&
      ids.length < 3
    )
      ids.push(x);
  return ids;
}

/** Order-insensitive key of a trio, to spot a repeat guess. */
export function trioKey(ids: ReadonlyArray<number>): string {
  return [...ids].sort((a, b) => a - b).join("|");
}
