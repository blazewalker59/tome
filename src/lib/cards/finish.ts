/**
 * Finish: how shiny YOUR copy of a book is. Rolled per card when you pull it
 * (luck), upgraded by better duplicates and by polish. Any book can come in
 * any finish; rarity is never a property of the book.
 *
 * Separately, the card's EDGE comes from your own rating once you've read it
 * (gilt at 4★, holo at 5★). Luck can't fake taste; taste can't fake luck.
 */

import type { Finish } from "@/db/schema";

export type { Finish };

export const FINISH_ORDER: ReadonlyArray<Finish> = [
  "standard",
  "foil",
  "holo",
  "mythic",
];

/** Rarest first, the order collectors scan in. */
export const FINISHES_DESC: ReadonlyArray<Finish> = [...FINISH_ORDER].reverse();

export const FINISH_RANK: Record<Finish, number> = {
  standard: 0,
  foil: 1,
  holo: 2,
  mythic: 3,
};

export const FINISH_LABEL: Record<Finish, string> = {
  standard: "Standard",
  foil: "Foil",
  holo: "Holo",
  mythic: "Mythic",
};

export type OddsTable = Partial<Record<Finish, number>>;

/** Slots 1–4 of every pack. */
export const BASE_ODDS: Record<Finish, number> = {
  standard: 0.7,
  foil: 0.2,
  holo: 0.08,
  mythic: 0.02,
};

/** Slot 5, the hit: always Foil or better. */
export const HIT_ODDS: OddsTable = { foil: 0.7, holo: 0.24, mythic: 0.06 };

/** Completion rewards can guarantee a better hit. */
export const HIT_FLOOR_ODDS: Record<"foil" | "holo" | "mythic", OddsTable> = {
  foil: HIT_ODDS,
  holo: { holo: 0.8, mythic: 0.2 },
  mythic: { mythic: 1 },
};

export const PACK_SIZE = 5;

export function rollFinish(rng: () => number, table: OddsTable): Finish {
  let r = rng();
  // Rarest first, so the cumulative walk is stable and exact at 1.0.
  for (const f of FINISHES_DESC) {
    const p = table[f] ?? 0;
    if (r < p) return f;
    r -= p;
  }
  return FINISH_ORDER.find((f) => (table[f] ?? 0) > 0) ?? "standard";
}

/** The odds each slot of a pack uses (the last slot is the hit). */
export function slotTables(
  size = PACK_SIZE,
  floor: keyof typeof HIT_FLOOR_ODDS = "foil",
): Array<OddsTable> {
  return Array.from({ length: size }, (_, i) =>
    i === size - 1 ? HIT_FLOOR_ODDS[floor] : BASE_ODDS,
  );
}

function atLeast(table: OddsTable, f: Finish): number {
  return FINISH_ORDER.filter((x) => FINISH_RANK[x] >= FINISH_RANK[f]).reduce(
    (s, x) => s + (table[x] ?? 0),
    0,
  );
}

export interface PackOdds {
  /** Per card in slots 1–4, and in the hit slot. */
  perCard: Record<Finish, number>;
  hit: Record<Finish, number>;
  /** Chance a pack contains at least one card of this finish or better. */
  atLeastOne: Record<Finish, number>;
  /** Expected Mythics per pack, and "about 1 in N packs". */
  mythicsPerPack: number;
  oneMythicIn: number;
}

/** The published odds, computed from the same tables the server rolls with. */
export function packOdds(
  floor: keyof typeof HIT_FLOOR_ODDS = "foil",
  size = PACK_SIZE,
): PackOdds {
  const slots = slotTables(size, floor);
  const full = (t: OddsTable) =>
    Object.fromEntries(FINISH_ORDER.map((f) => [f, t[f] ?? 0])) as Record<
      Finish,
      number
    >;
  const atLeastOne = Object.fromEntries(
    FINISH_ORDER.map((f) => [
      f,
      1 - slots.reduce((p, t) => p * (1 - atLeast(t, f)), 1),
    ]),
  ) as Record<Finish, number>;
  const mythicsPerPack = slots.reduce((s, t) => s + (t.mythic ?? 0), 0);
  return {
    perCard: full(BASE_ODDS),
    hit: full(slots[size - 1]!),
    atLeastOne,
    mythicsPerPack,
    oneMythicIn: Math.round(1 / mythicsPerPack),
  };
}

export function pct(p: number): string {
  if (p >= 0.995) return "100%";
  if (p > 0 && p < 0.01) return "<1%";
  return `${Math.round(p * 100)}%`;
}

// ── Duplicates ──────────────────────────────────────────────────────────

/** Polish needed to raise a copy one tier (never into Mythic). */
export const POLISH_PER_TIER = 3;

export type PullOutcome = "new" | "upgraded" | "polished" | "kept";

export interface Copy {
  finish: Finish;
  polish: number;
}

/**
 * Pulling a book you already own: a better finish replaces yours
 * ("upgraded"); otherwise the copy gains polish, and every
 * {@link POLISH_PER_TIER} polish raises it a tier, up to Holo ("polished").
 * A Mythic (or a maxed Holo) has nothing left to gain ("kept").
 */
export function applyDuplicate(
  copy: Copy,
  pulled: Finish,
): Copy & { outcome: PullOutcome } {
  if (FINISH_RANK[pulled] > FINISH_RANK[copy.finish])
    return { finish: pulled, polish: 0, outcome: "upgraded" };
  if (FINISH_RANK[copy.finish] >= FINISH_RANK.holo)
    return { ...copy, polish: 0, outcome: "kept" };
  const polish = copy.polish + 1;
  if (polish >= POLISH_PER_TIER) {
    const finish = FINISH_ORDER[FINISH_RANK[copy.finish] + 1]!;
    return { finish, polish: 0, outcome: "upgraded" };
  }
  return { finish: copy.finish, polish, outcome: "polished" };
}

// ── Edge (from your rating) ─────────────────────────────────────────────

export type Edge = "none" | "gilt" | "holo";

/** 5★ → holo edge, 4–4.5★ → gilt edge, otherwise none. */
export function edgeFor(rating: number | null): Edge {
  if (rating === null) return "none";
  if (rating >= 5) return "holo";
  if (rating >= 4) return "gilt";
  return "none";
}
