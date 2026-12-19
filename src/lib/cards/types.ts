/**
 * UI-facing card shape, decoupled from Drizzle rows so components never
 * import DB types. Built by `toCardData` in `book-to-card.ts`.
 */

import type { CardSource, CardState, Rarity } from "@/db/schema";

export type { CardState, Rarity };
export type Genre = string;

/** Finish on a bound card, from the reader's own rating. */
export type Finish = "plain" | "gilt" | "holo";

/** The personal layer printed on a card the reader owns. */
export interface Plate {
  state: CardState;
  /** "Reader #212": nth Tome reader to bind this book (bound only). */
  readerNumber: number | null;
  /** Epoch ms the book was read, or null ("read before Tome", undated). */
  boundAt: number | null;
  preTome: boolean;
  rating: number | null;
  finish: Finish;
  /** Where it came from: "Hardcover import", "Daily #18", "Pack". */
  source: string;
  /** Machine form of `source`, for filtering. */
  origin?: CardSource;
  /** Epoch ms it joined the binder. */
  acquiredAt?: number | null;
}

export interface CardData {
  id: number;
  title: string;
  authors: ReadonlyArray<string>;
  coverUrl: string;
  description: string;
  pageCount: number;
  publishedYear: number;
  genre: Genre;
  rarity: Rarity;
  /** Max 3, from Hardcover's community mood tags. */
  moodTags: ReadonlyArray<string>;
  /** Present when the viewer owns this card. */
  plate?: Plate;
}
