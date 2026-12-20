/**
 * Which series a book is shown as part of. Hardcover often lists several
 * (e.g. "Mistborn" and the wider "Cosmere"); the tightest one, the series
 * with the fewest books that still has a position for this book, reads
 * best: "Mistborn #1", not "The Cosmere #4".
 */

export interface SeriesRow {
  position: number | null;
  compilation?: boolean | null;
  series: { name: string | null; books_count: number | null } | null;
}

export interface SeriesInfo {
  name: string;
  position: number | null;
}

export function pickSeries(rows: ReadonlyArray<SeriesRow>): SeriesInfo | null {
  const usable = rows
    .filter((r) => !r.compilation && r.series?.name?.trim())
    .map((r) => ({
      name: r.series!.name!.trim(),
      position: typeof r.position === "number" ? r.position : null,
      size: r.series!.books_count ?? Number.POSITIVE_INFINITY,
    }));
  if (usable.length === 0) return null;
  usable.sort(
    (a, b) =>
      Number(b.position !== null) - Number(a.position !== null) ||
      Number(b.size >= 2) - Number(a.size >= 2) ||
      a.size - b.size ||
      a.name.localeCompare(b.name),
  );
  const best = usable[0]!;
  return { name: best.name, position: best.position };
}

/** "Mistborn #1", "Discworld #0.5", or just the name. */
export function formatSeries(s: SeriesInfo): string {
  if (s.position === null) return s.name;
  const n = Number.isInteger(s.position)
    ? String(s.position)
    : String(Math.round(s.position * 10) / 10);
  return `${s.name} #${n}`;
}
