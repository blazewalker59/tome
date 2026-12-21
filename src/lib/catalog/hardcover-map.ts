/**
 * Hardcover → Tome catalog mapping. Pure: no I/O, so every rule here is
 * unit-tested and shared by the admin reseed, user imports and the local
 * fixture seed.
 *
 * Every field on a Tome card comes from Hardcover: title, authors, cover,
 * year, pages and description from the book; genre and moods from the
 * community-voted `cached_tags`; rating, ratings count and readers count for
 * the puzzle. Nothing is hand-curated, so nothing can drift
 * the way the old per-pack mood cycling did.
 */

/**
 * The shape of a Hardcover `books` row as Tome queries it (see
 * `src/server/hardcover.ts`). Every field is optional because Hardcover's
 * data is community-maintained and sparse; the mapper copes with absence.
 */
import { hasNonLatin } from "@/lib/catalog/quality";

export interface HardcoverBookRaw {
  id: number;
  slug?: string | null;
  title?: string | null;
  description?: string | null;
  pages?: number | null;
  release_year?: number | null;
  rating?: number | string | null;
  ratings_count?: number | null;
  users_read_count?: number | null;
  cached_image?: { url?: string | null } | string | null;
  image?: { url?: string | null } | null;
  cached_tags?: Record<
    string,
    Array<{ tag?: string | null; count?: number | null }> | null | undefined
  > | null;
  cached_contributors?: Array<{
    contribution?: string | null;
    name?: string | null;
    author?: { name?: string | null } | null;
  }> | null;
}

/** A row of Hardcover `user_books` as the import queries it. */
export interface HardcoverUserBook {
  /** 1 Want to Read · 2 Currently Reading · 3 Read (5 DNF is never fetched). */
  status_id: number;
  rating?: number | string | null;
  last_read_date?: string | null;
  user_book_reads?: Array<{
    started_at?: string | null;
    finished_at?: string | null;
  }> | null;
  book: HardcoverBookRaw | null;
}

export interface BookRow {
  id: number;
  slug: string | null;
  title: string;
  authors: Array<string>;
  authorsText: string;
  coverUrl: string | null;
  description: string | null;
  pages: number | null;
  releaseYear: number | null;
  genre: string;
  moods: Array<string>;
  rating: number | null;
  ratingsCount: number;
  readersCount: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Genre
// ─────────────────────────────────────────────────────────────────────────────

const GENRE_ALIASES: Record<string, string> = {
  "sci-fi": "science-fiction",
  scifi: "science-fiction",
  "science-fiction": "science-fiction",
  "literary-fiction": "literary-fiction",
  literary: "literary-fiction",
  fiction: "fiction",
  classics: "classics",
  classic: "classics",
  "non-fiction": "nonfiction",
  nonfiction: "nonfiction",
  biography: "memoir",
  autobiography: "memoir",
  memoir: "memoir",
  "biography-and-memoir": "memoir",
  history: "history",
  "self-help": "self-help",
  psychology: "nonfiction",
  philosophy: "nonfiction",
  "true-crime": "true-crime",
  "historical-fiction": "historical-fiction",
  historical: "historical-fiction",
  mystery: "mystery",
  crime: "mystery",
  "mystery-and-thriller": "thriller",
  thriller: "thriller",
  suspense: "thriller",
  horror: "horror",
  romance: "romance",
  "romantic-comedy": "romance",
  fantasy: "fantasy",
  poetry: "poetry",
  "graphic-novel": "graphic-novel",
  "graphic-novels": "graphic-novel",
  comics: "graphic-novel",
  "young-adult": "young-adult",
  ya: "young-adult",
  childrens: "childrens",
  "children-s": "childrens",
  "middle-grade": "childrens",
  dystopian: "science-fiction",
  "speculative-fiction": "science-fiction",
  adventure: "adventure",
  humor: "humor",
  lgbtq: "fiction",
};

/** Umbrella tags almost every book carries; a specific genre beats them. */
const UMBRELLA = new Set(["fiction", "nonfiction"]);

export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function normalizeGenre(raw: string | null | undefined): string | null {
  const slug = slugify(raw ?? "");
  return GENRE_ALIASES[slug] ?? null;
}

/**
 * Most-voted recognised genre tag, preferring a specific genre over the
 * Fiction / Nonfiction umbrella. Unrecognised tags are ignored; a book with
 * no recognised tag gets "fiction".
 */
export function genreFromTags(tags: HardcoverBookRaw["cached_tags"]): string {
  const ranked = [...(tags?.Genre ?? [])]
    .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
    .map((t) => normalizeGenre(t.tag))
    .filter((g): g is string => g !== null);
  return ranked.find((g) => !UMBRELLA.has(g)) ?? ranked[0] ?? "fiction";
}

// ─────────────────────────────────────────────────────────────────────────────
// Moods
// ─────────────────────────────────────────────────────────────────────────────

/** Hardcover mood tag (slugified) → Tome's word for it. */
const MOOD_VOCAB: Record<string, string> = {
  adventurous: "adventurous",
  challenging: "challenging",
  dark: "dark",
  emotional: "emotional",
  funny: "funny",
  hopeful: "hopeful",
  informative: "informative",
  inspiring: "inspiring",
  lighthearted: "lighthearted",
  "light-hearted": "lighthearted",
  mysterious: "mysterious",
  reflective: "reflective",
  relaxing: "cozy",
  cozy: "cozy",
  sad: "sad",
  tense: "tense",
  romantic: "romantic",
  "fast-paced": "fast-paced",
  "slow-paced": "slow-burn",
  "slow-burn": "slow-burn",
  whimsical: "whimsical",
  atmospheric: "atmospheric",
  thoughtful: "reflective",
  heartbreaking: "sad",
  "thought-provoking": "challenging",
  epic: "epic",
  spooky: "dark",
  witty: "funny",
};

/** Minimum community votes for a mood to count. */
export const MIN_MOOD_VOTES = 2;

/**
 * Top three community moods by vote count, mapped to Tome's vocabulary.
 * A book with too few votes gets no moods: showing nothing beats guessing.
 */
export function moodsFromTags(
  tags: HardcoverBookRaw["cached_tags"],
): Array<string> {
  const out: Array<string> = [];
  const ranked = [...(tags?.Mood ?? [])].sort(
    (a, b) => (b.count ?? 0) - (a.count ?? 0),
  );
  for (const t of ranked) {
    if ((t.count ?? MIN_MOOD_VOTES) < MIN_MOOD_VOTES) continue;
    const mood = MOOD_VOCAB[slugify(t.tag ?? "")];
    if (mood && !out.includes(mood)) out.push(mood);
    if (out.length === 3) break;
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Book row
// ─────────────────────────────────────────────────────────────────────────────

export function authorsOf(raw: HardcoverBookRaw): Array<string> {
  const names: Array<string> = [];
  for (const c of raw.cached_contributors ?? []) {
    // Translators, illustrators, narrators… aren't the author.
    if (c.contribution && c.contribution !== "Author") continue;
    const name = (c.author?.name ?? c.name ?? "").trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names.slice(0, 3);
}

export function coverOf(raw: HardcoverBookRaw): string | null {
  const cached =
    typeof raw.cached_image === "string"
      ? raw.cached_image
      : raw.cached_image?.url;
  const url = cached ?? raw.image?.url ?? null;
  return url && /^https?:\/\//.test(url) ? url : null;
}

function toNumber(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === "string" ? Number.parseFloat(v) : v;
  return Number.isFinite(n) ? n : null;
}

/** Strip marketing subtitles Hardcover sometimes folds into titles. */
export function cleanTitle(title: string): string {
  return title
    .replace(
      /\s*[(:]\s*(a novel|special (collector'?s )?edition|anniversary edition)\)?\s*$/i,
      "",
    )
    .trim();
}

export function toBookRow(raw: HardcoverBookRaw): BookRow | null {
  const title = cleanTitle(raw.title?.trim() ?? "");
  if (!title || !Number.isInteger(raw.id)) return null;
  const authors = authorsOf(raw);
  const rating = toNumber(raw.rating);
  return {
    id: raw.id,
    slug: raw.slug ?? null,
    title,
    authors,
    authorsText: authors.join(" ").toLowerCase(),
    coverUrl: coverOf(raw),
    description: raw.description?.trim() || null,
    pages: raw.pages && raw.pages > 0 ? raw.pages : null,
    releaseYear:
      raw.release_year && raw.release_year > 0 ? raw.release_year : null,
    genre: genreFromTags(raw.cached_tags),
    moods: moodsFromTags(raw.cached_tags),
    rating: rating !== null && rating > 0 && rating <= 5 ? rating : null,
    ratingsCount: raw.ratings_count ?? 0,
    readersCount: raw.users_read_count ?? 0,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Pool
// ─────────────────────────────────────────────────────────────────────────────

/** Minimum Hardcover ratings for a book to enter the pack/puzzle pool. */
export const POOL_MIN_RATINGS = 50;
/** Stricter floor for the rating puzzle, so an average means something. */
export const PUZZLE_MIN_RATINGS = 100;

const OMNIBUS =
  /\b(box(ed)?\s*set|collection|omnibus|trilogy|complete (works|novels|series)|books?\s+\d+\s*[-–&]\s*\d+|\d+\s*books? in \d)\b/i;

export function isPoolEligible(row: BookRow): boolean {
  return (
    row.coverUrl !== null &&
    row.rating !== null &&
    row.authors.length > 0 &&
    row.ratingsCount >= POOL_MIN_RATINGS &&
    !OMNIBUS.test(row.title) &&
    // Boards and title puzzles need a title players can read.
    !hasNonLatin(row.title)
  );
}

function workKey(row: BookRow): string {
  return `${slugify(row.title)}|${slugify(row.authors[0] ?? "")}`;
}

/**
 * Pool ids: eligible books, one per title+first-author (the most-read wins
 * when Hardcover holds duplicate works).
 */
export function selectPool(rows: ReadonlyArray<BookRow>): Set<number> {
  const best = new Map<string, BookRow>();
  for (const row of rows) {
    if (!isPoolEligible(row)) continue;
    const key = workKey(row);
    const prev = best.get(key);
    if (!prev || row.readersCount > prev.readersCount) best.set(key, row);
  }
  return new Set([...best.values()].map((r) => r.id));
}
