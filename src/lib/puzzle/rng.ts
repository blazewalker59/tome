/**
 * Deterministic randomness for the daily puzzle.
 *
 * Every player must get the same board on the same date, on every runtime
 * (Workers, Node, the browser), forever. So the puzzle never touches
 * `Math.random`: a date string is hashed to a 32-bit seed (FNV-1a) and fed
 * to mulberry32, a tiny well-distributed PRNG. Neither is cryptographic —
 * nothing here is a secret the seed protects; the ratings are hidden by
 * keeping them server-side, not by the RNG.
 */

export type Rng = () => number;

/** FNV-1a 32-bit hash of a string. Stable across runtimes. */
export function hashSeed(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: returns floats in [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [0, n). */
export function randInt(rng: Rng, n: number): number {
  return Math.floor(rng() * n);
}

/** Fisher–Yates shuffle into a new array. */
export function shuffled<T>(rng: Rng, items: ReadonlyArray<T>): Array<T> {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
