/**
 * Catalog rows → the puzzle's view of a book. Shared by the server (rows from
 * D1) and by scripts/tests (rows mapped from the Hardcover fixture).
 */

import type { BookRow, HardcoverBookRaw } from "@/lib/catalog/hardcover-map";
import type { PuzzleBook } from "@/lib/puzzle/types";
import { selectPool, toBookRow } from "@/lib/catalog/hardcover-map";

export function toPuzzleBook(row: BookRow): PuzzleBook | null {
  if (row.rating === null) return null;
  return {
    id: row.id,
    title: row.title,
    authors: row.authors,
    coverUrl: row.coverUrl,
    genre: row.genre,
    rating: row.rating,
    ratingsCount: row.ratingsCount,
    readersCount: row.readersCount,
    year: row.releaseYear,
    pages: row.pages,
    moods: row.moods,
    description: row.description,
  };
}

/** Raw Hardcover books → the pool the puzzle and packs draw from. */
export function poolFromRaw(
  raws: ReadonlyArray<HardcoverBookRaw>,
): Array<PuzzleBook> {
  const rows = raws.map(toBookRow).filter((r): r is BookRow => r !== null);
  const ids = selectPool(rows);
  return rows
    .filter((r) => ids.has(r.id))
    .map(toPuzzleBook)
    .filter((b): b is PuzzleBook => b !== null);
}
