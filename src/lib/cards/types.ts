/**
 * UI-facing card shape, decoupled from Drizzle rows so components never
 * import DB types. Built by `toCardData` in `book-to-card.ts`.
 */

import type { CardSource, CardState, Finish } from "@/db/schema";
import type { Edge } from "@/lib/cards/finish";

export type { CardState, Edge, Finish };
export type Genre = string;

/** The personal layer printed on a card the reader owns. */
export interface Plate {
  state: CardState;
  /** "Reader #212": nth Tome reader to bind this book (bound only). */
  readerNumber: number | null;
  /** Epoch ms the book was read, or null ("read before Tome", undated). */
  boundAt: number | null;
  preTome: boolean;
  rating: number | null;
  /** This copy's shine: rolled when pulled, raised by duplicates. */
  finish: Finish;
  /** Duplicates toward the next finish tier (0–2). */
  polish: number;
  /** From your rating once read: gilt edge at 4★, holo edge at 5★. */
  edge: Edge;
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
  /** Max 3, from Hardcover's community mood tags. */
  moodTags: ReadonlyArray<string>;
  /** Present when the viewer owns this card. */
  plate?: Plate;
  /** The starter set this book belongs to, if any. */
  set?: CardSet;
}

/** A book's place in a starter set: printed as "MF 012/062". */
export interface CardSet {
  slug: string;
  code: string;
  name: string;
  number: number;
  total: number;
}
