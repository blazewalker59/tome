/**
 * Book row (+ the viewer's card, if any) → `CardData` for the UI.
 */

import type { CardSource, CardState, Rarity } from "@/db/schema";
import type { CardData, Finish, Plate } from "./types";

export interface BookLike {
  id: number;
  title: string;
  authors: ReadonlyArray<string>;
  coverUrl: string | null;
  description: string | null;
  pages: number | null;
  releaseYear: number | null;
  genre: string;
  rarity: Rarity;
  moods: ReadonlyArray<string>;
}

export interface CardLike {
  state: CardState;
  source: CardSource;
  sourceRef: string | null;
  boundAt: Date | null;
  readerNumber: number | null;
  preTome: boolean;
  rating: number | null;
  /** When it joined the binder (sorting "Recent"). */
  acquiredAt?: Date | null;
}

/** 5★ → holo, 4–4.5★ → gilt edge, anything else → plain cloth. */
export function finishFor(rating: number | null): Finish {
  if (rating === null) return "plain";
  if (rating >= 5) return "holo";
  if (rating >= 4) return "gilt";
  return "plain";
}

export function sourceLabel(source: CardSource, ref: string | null): string {
  if (source === "import") return "Hardcover import";
  if (source === "daily") return ref ? `Daily · ${ref}` : "Daily puzzle";
  return "Pack";
}

export function toPlate(card: CardLike): Plate {
  return {
    state: card.state,
    readerNumber: card.readerNumber,
    boundAt: card.boundAt ? card.boundAt.getTime() : null,
    preTome: card.preTome,
    rating: card.rating,
    finish: card.state === "bound" ? finishFor(card.rating) : "plain",
    source: sourceLabel(card.source, card.sourceRef),
    origin: card.source,
    acquiredAt: card.acquiredAt ? card.acquiredAt.getTime() : null,
  };
}

export function toCardData(book: BookLike, card?: CardLike | null): CardData {
  return {
    id: book.id,
    title: book.title,
    authors: book.authors,
    // Components need a string; a 1×1 SVG renders as a blank tile.
    coverUrl:
      book.coverUrl ??
      'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>',
    description: book.description ?? "",
    pageCount: book.pages ?? 0,
    publishedYear: book.releaseYear ?? 0,
    genre: book.genre,
    rarity: book.rarity,
    moodTags: book.moods,
    plate: card ? toPlate(card) : undefined,
  };
}
