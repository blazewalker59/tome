/**
 * Pack pulls. Pure: the server passes the set's books, what the player owns
 * and a seeded RNG.
 *
 * A pack is {@link PACK_SIZE} distinct books from ONE set. Books you don't
 * own yet are {@link UNOWNED_WEIGHT}× as likely as ones you do, so a set
 * fills up quickly and duplicates become upgrades later. Each card's finish
 * is rolled independently: slots 1–4 use the base odds, slot 5 is the hit
 * (Foil or better; reward packs can raise its floor). See `finish.ts`.
 */

import { PACK_SIZE, rollFinish, slotTables } from "./finish";
import type { HIT_FLOOR_ODDS } from "./finish";
import type { Finish } from "@/lib/cards/finish";
import type { Rng } from "@/lib/puzzle/rng";

export { PACK_SIZE };

export const UNOWNED_WEIGHT = 3;

export interface Pull {
  bookId: number;
  finish: Finish;
}

/** Weighted sample of up to `count` distinct book ids. */
export function pickBooks(
  bookIds: ReadonlyArray<number>,
  owned: ReadonlySet<number>,
  rng: Rng,
  count = PACK_SIZE,
): Array<number> {
  // Stable order so the same RNG stream always gives the same pack.
  const pool = [...new Set(bookIds)].sort((a, b) => a - b);
  const weight = (id: number) => (owned.has(id) ? 1 : UNOWNED_WEIGHT);
  const out: Array<number> = [];
  while (out.length < count && pool.length > 0) {
    const total = pool.reduce((s, id) => s + weight(id), 0);
    let target = rng() * total;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      target -= weight(pool[i]!);
      if (target < 0) {
        idx = i;
        break;
      }
    }
    out.push(pool[idx]!);
    pool.splice(idx, 1);
  }
  return out;
}

/** Roll a whole pack: books first, then a finish per slot. */
export function rollPack(args: {
  bookIds: ReadonlyArray<number>;
  owned: ReadonlySet<number>;
  rng: Rng;
  floor?: keyof typeof HIT_FLOOR_ODDS;
  size?: number;
}): Array<Pull> {
  const size = args.size ?? PACK_SIZE;
  const books = pickBooks(args.bookIds, args.owned, args.rng, size);
  const tables = slotTables(books.length, args.floor ?? "foil");
  return books.map((bookId, i) => ({
    bookId,
    finish: rollFinish(args.rng, tables[i]!),
  }));
}
