/**
 * Pure helpers that turn Hardcover data into the puzzle's offline snapshot.
 *
 * The daily puzzle never calls Hardcover at request time. A script
 * (`scripts/puzzle-snapshot.ts`) pulls candidate books once — live from the
 * Hardcover API, or from the Hardcover payloads Tome has already cached in
 * D1 — runs them through `buildSnapshot`, and writes a JSON file the server
 * reads. Everything here is I/O-free so it can be unit-tested.
 */

import type { PuzzleBook } from "@/lib/puzzle/generate";

/** Below this many ratings an average is too noisy to puzzle over. */
export const DEFAULT_MIN_RATINGS = 100;

export interface PuzzleSnapshot {
  source: "hardcover-api" | "tome-d1-hardcover-cache";
  generatedAt: string;
  minRatings: number;
  /** Attribution required wherever the data is shown. */
  attribution: string;
  books: Array<PuzzleBook>;
}

export const ATTRIBUTION =
  "Book data and ratings from Hardcover (hardcover.app)";

/** Collapse the catalog's spelling variants onto one slug per genre. */
const GENRE_ALIASES: Record<string, string> = {
  "sci-fi": "science-fiction",
  scifi: "science-fiction",
  "science-fiction": "science-fiction",
  "literary-fiction": "literary-fiction",
  literary: "literary-fiction",
  fiction: "literary-fiction",
  classics: "literary-fiction",
  "non-fiction": "nonfiction",
  nonfiction: "nonfiction",
  biography: "memoir",
  autobiography: "memoir",
  memoir: "memoir",
  history: "nonfiction",
  "self-help": "nonfiction",
  psychology: "nonfiction",
  "true-crime": "nonfiction",
  "historical-fiction": "historical-fiction",
  historical: "historical-fiction",
  mystery: "mystery",
  crime: "mystery",
  thriller: "thriller",
  suspense: "thriller",
  horror: "horror",
  romance: "romance",
  fantasy: "fantasy",
  poetry: "poetry",
  "graphic-novel": "graphic-novel",
  comics: "graphic-novel",
  "young-adult": "young-adult",
};

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function normalizeGenre(raw: string | null | undefined): string {
  const slug = slugify(raw ?? "");
  return GENRE_ALIASES[slug] ?? (slug || "literary-fiction");
}

/**
 * Pick one genre from Hardcover's `cached_tags.Genre` list. Specific
 * genres beat the generic "Fiction"/"Nonfiction" umbrella tags, which
 * Hardcover users attach to almost everything.
 */
export function genreFromTags(
  tags:
    | Record<string, Array<{ tag?: string | null }> | undefined>
    | null
    | undefined,
): string {
  const genres = (tags?.Genre ?? [])
    .map((t) => normalizeGenre(t.tag))
    .filter(Boolean);
  const specific = genres.find(
    (g) => g !== "literary-fiction" && g !== "nonfiction",
  );
  return specific ?? genres[0] ?? "literary-fiction";
}

/** Raw input shape shared by both sources, after their own parsing. */
export interface RawCandidate {
  hardcoverId: number;
  title: string | null | undefined;
  authors: ReadonlyArray<string>;
  coverUrl: string | null | undefined;
  genre: string;
  rating: number | string | null | undefined;
  ratingsCount: number | null | undefined;
  year: number | null | undefined;
}

function normKey(title: string, author: string): string {
  return `${slugify(title)}|${slugify(author)}`;
}

/**
 * Filter + normalise + dedupe. Drops books with no cover, no rating, too
 * few ratings, or a title we already have (Hardcover can hold several
 * works with the same title/author — box sets, special editions). Output
 * is sorted by Hardcover id so the file diff is stable.
 */
export function buildSnapshotBooks(
  raws: ReadonlyArray<RawCandidate>,
  minRatings = DEFAULT_MIN_RATINGS,
): Array<PuzzleBook> {
  const seen = new Set<string>();
  const out: Array<PuzzleBook> = [];
  // Most-rated first so the canonical edition wins a dedupe.
  const ordered = [...raws].sort(
    (a, b) => (b.ratingsCount ?? 0) - (a.ratingsCount ?? 0),
  );
  for (const raw of ordered) {
    const rating =
      typeof raw.rating === "string"
        ? Number.parseFloat(raw.rating)
        : raw.rating;
    const title = raw.title?.trim();
    if (!title || !raw.coverUrl) continue;
    if (rating == null || !Number.isFinite(rating) || rating <= 0 || rating > 5)
      continue;
    if ((raw.ratingsCount ?? 0) < minRatings) continue;
    if (
      /\b(box(ed)? set|collection|omnibus|books? \d+\s*-\s*\d+)\b/i.test(title)
    )
      continue;
    const key = normKey(title, raw.authors[0] ?? "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `hc:${raw.hardcoverId}`,
      hardcoverId: raw.hardcoverId,
      title,
      authors: raw.authors.slice(0, 3),
      coverUrl: raw.coverUrl,
      genre: normalizeGenre(raw.genre),
      rating: Math.round(rating * 10_000) / 10_000,
      ratingsCount: raw.ratingsCount ?? 0,
      year: raw.year ?? null,
    });
  }
  return out.sort((a, b) => a.hardcoverId - b.hardcoverId);
}

/** Author names from a Hardcover `contributions` list (authors only). */
export function authorsFromContributions(
  contributions:
    | ReadonlyArray<{
        contribution?: string | null;
        author?: { name?: string | null } | null;
      }>
    | null
    | undefined,
): Array<string> {
  return (contributions ?? [])
    .filter((c) => !c.contribution || c.contribution === "Author")
    .map((c) => c.author?.name?.trim())
    .filter((n): n is string => Boolean(n));
}
