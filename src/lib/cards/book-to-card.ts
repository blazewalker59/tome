/**
 * Book row (+ the viewer's card, if any) → `CardData` for the UI.
 */

import { edgeFor } from "./finish";
import type { CardSource, CardState, Finish } from "@/db/schema";
import type { CardData, CardSet, Plate } from "./types";

export interface BookLike {
  id: number;
  title: string;
  authors: ReadonlyArray<string>;
  coverUrl: string | null;
  description: string | null;
  pages: number | null;
  releaseYear: number | null;
  genre: string;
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
  finish?: Finish;
  polish?: number;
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
    finish: card.finish ?? "standard",
    polish: card.polish ?? 0,
    edge: card.state === "bound" ? edgeFor(card.rating) : "none",
    source: sourceLabel(card.source, card.sourceRef),
    origin: card.source,
    acquiredAt: card.acquiredAt ? card.acquiredAt.getTime() : null,
  };
}

export function toCardData(
  book: BookLike,
  card?: CardLike | null,
  set?: CardSet | null,
): CardData {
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
    moodTags: book.moods,
    plate: card ? toPlate(card) : undefined,
    set: set ?? undefined,
  };
}
