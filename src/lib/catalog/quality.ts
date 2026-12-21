/**
 * Catalog quality: what a player sees should read as an English book
 * card. Hardcover's book-level record sometimes carries a translated title
 * ("A última festa"), an original-script title ("道德經 (…)"), sentence
 * case ("The prologue to the Canterbury tales"), a German blurb, or the
 * cover of an odd foreign edition.
 *
 *   qualityFlags(book)    what's wrong, for the admin report
 *   curate(book, english) the fix, given its most-read English edition
 */

/**
 * Anything outside Latin script (accents included), shared punctuation,
 * digits and symbols ("Common") and combining marks ("Inherited").
 */
const NON_LATIN = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;

export function hasNonLatin(text: string | null | undefined): boolean {
  return Boolean(text && NON_LATIN.test(text));
}

/** Words kept lowercase in a title (unless first or last). */
const MINOR = new Set(
  "a an the and but or nor for so yet of in on at to by from with as into onto over upon via vs per than about through".split(
    " ",
  ),
);

function significantWords(title: string): Array<string> {
  return (title.split(":")[0] ?? title)
    .split(/\s+/)
    .slice(1)
    .map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""))
    .filter(
      (w) =>
        w.length >= 3 && !MINOR.has(w.toLowerCase()) && !/^[dlDL]['’]/.test(w),
    );
}

/** "The prologue to the Canterbury tales": most real words lowercase. */
export function isSentenceCase(title: string): boolean {
  const words = significantWords(title);
  const lower = words.filter((w) => w[0] === w[0]!.toLowerCase());
  return lower.length > 0 && lower.length * 2 >= words.length;
}

/** English title case (Chicago-ish): capitalise all but minor words. */
export function titleCase(title: string): string {
  const parts = title.split(/(\s+)/);
  const words = parts.filter((p) => p.trim()).length;
  let i = 0;
  let afterColon = false;
  return parts
    .map((p) => {
      if (!p.trim()) return p;
      const first = i === 0 || afterColon;
      const last = i === words - 1;
      i++;
      afterColon = p.endsWith(":");
      const bare = p.toLowerCase().replace(/[^\p{L}']/gu, "");
      if (!first && !last && MINOR.has(bare)) return p.toLowerCase();
      // Keep deliberate inner capitals ("McCarthy", "iPhone", "d'Urbervilles").
      return p.replace(/\p{L}/u, (c) => c.toUpperCase());
    })
    .join("");
}

const STOPWORDS = new Set(
  "the and of to a in is that his her with for as on was it he she their they from by an be this who are but have its at one which into when has not".split(
    " ",
  ),
);

/** Rough language check for prose: English stopword share. */
export function looksEnglish(text: string | null | undefined): boolean {
  if (!text) return false;
  const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
  if (words.length < 12) return true; // too short to judge
  return words.filter((w) => STOPWORDS.has(w)).length / words.length >= 0.12;
}

function norm(s: string): Array<string> {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !MINOR.has(w));
}

/** Do two titles share a meaningful word? (Translations usually don't.) */
export function sharesWords(a: string, b: string): boolean {
  const left = new Set(norm(a));
  return norm(b).some((w) => left.has(w));
}

/** "Tao Te Ching (The Stormlight Archive, #1)" → "Tao Te Ching". */
export function cleanEditionTitle(title: string): string {
  return title
    .replace(/\s*\([^)]*#\s*\d[^)]*\)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export type QualityFlag =
  | "non-latin-title"
  | "sentence-case-title"
  | "non-english-description"
  | "non-latin-description"
  | "no-description"
  | "no-cover"
  | "foreign-edition";

export interface QualityInput {
  title: string;
  description: string | null;
  coverUrl: string | null;
  /** Set by the details sync when the record isn't backed by English data. */
  foreignEdition?: boolean;
}

export function qualityFlags(b: QualityInput): Array<QualityFlag> {
  const flags: Array<QualityFlag> = [];
  if (hasNonLatin(b.title)) flags.push("non-latin-title");
  else if (isSentenceCase(b.title)) flags.push("sentence-case-title");
  if (!b.description?.trim()) flags.push("no-description");
  else {
    if (!looksEnglish(b.description)) flags.push("non-english-description");
    if (hasNonLatin(b.description.slice(0, 300)))
      flags.push("non-latin-description");
  }
  if (!b.coverUrl) flags.push("no-cover");
  if (b.foreignEdition) flags.push("foreign-edition");
  return flags;
}

/** A book's most-read English edition (with a cover), from Hardcover. */
export interface EnglishEdition {
  id: number;
  title: string;
  usersCount: number;
  coverUrl: string | null;
}

export interface Curated {
  title?: string;
  coverUrl?: string;
  reasons: Array<string>;
}

/** Hardcover cover URLs name the edition they belong to. */
export function coverEditionId(url: string | null): number | null {
  const m = /assets\.hardcover\.app\/editions?\/(\d+)\//.exec(url ?? "");
  return m ? Number(m[1]) : null;
}

/** Function words that only appear in non-English titles. */
const FOREIGN_WORDS = new Set(
  "el los las del der das und les des une um uma minha todos il och het een du aux por para con mit zum dem ein eine nos nas dos ultimul".split(
    " ",
  ),
);
const ENGLISH_WORDS = new Set(
  "the of and in to for on with at from by is my your his her our their you me we be not".split(
    " ",
  ),
);
/** Listing junk, not a title: "Untitled", "… Collection Set", "… by X (1990) Mass Market Paperback". */
const JUNK_TITLE =
  /\b(untitled|collection|box(ed)? set|set of|paperback|hardcover|mass market|edition|omnibus)\b|\bby [A-Z]|\(\d{4}\)/i;

function titleWords(t: string): Array<string> {
  return t
    .toLowerCase()
    .split(/[^\p{L}']+/u)
    .filter(Boolean);
}

/**
 * A translated/foreign title in Latin script ("A última festa", "Der Fürst
 * des Zorns"): no English words at all, at least two real words, and an
 * accent or a foreign function word. "Fear and Loathing in Las Vegas",
 * "NOS4A2" and "Die Trying" are English.
 */
export function looksForeignTitle(title: string): boolean {
  const w = titleWords(title).filter((x) => x.length >= 2);
  if (w.length < 2 || w.some((x) => ENGLISH_WORDS.has(x))) return false;
  return (
    w.some((x) => FOREIGN_WORDS.has(x)) || w.some((x) => /[^a-z']/.test(x))
  );
}

/** A clean English title to put on a card (plain letters, no listing junk). */
export function looksEnglishTitle(title: string): boolean {
  return (
    title.trim().length > 0 &&
    !hasNonLatin(title) &&
    !/[^\x20-\x7E’‘“”–—…]/.test(title) &&
    !looksForeignTitle(title) &&
    !JUNK_TITLE.test(title)
  );
}

/** Popular enough that its title/cover is the book as readers know it. */
export const MIN_EDITION_READERS = 10;

/**
 * Decide the fix. `coverLanguage` is the language of the edition the
 * current cover came from, when Hardcover says (null: unknown source).
 */
/**
 * Covers a person checked and found to be a foreign edition that Hardcover
 * mislabels (no rule can tell). The value is a pinned English cover, or
 * null for "use the most-read English edition's". Applied by the details
 * sync. Add an id with a note when you spot one.
 */
export const REVIEWED_FOREIGN_COVERS: ReadonlyMap<number, string | null> =
  new Map([
    // Tao Te Ching: Turkish İş Bankası cover, attached even to the most-read
    // "English" edition; pinned to Penguin Classics (D. C. Lau).
    [
      77208,
      "https://assets.hardcover.app/edition/30402779/b393d3b1-dd3d-4a4b-9f09-6d9ed082f9e4.jpg",
    ],
    [428714, null], // Faust: Doğubatı Turkish edition
  ]);

/** Where the current cover came from, when Hardcover says. */
export interface CoverEdition {
  language: string | null;
  usersCount: number;
}

/**
 * An orphan cover: an edition with no language tag and almost no readers
 * (a Turkish Faust nobody tagged), next to a popular English edition. A
 * merely less-read English edition is a legitimate cover and stays.
 */
export const ORPHAN_MAX_READERS = 2;
export const POPULAR_EDITION = 50;

export function curate(
  book: { id?: number; title: string; coverUrl: string | null },
  english: EnglishEdition | null,
  cover: CoverEdition | null,
): Curated {
  const reviewed =
    book.id !== undefined && REVIEWED_FOREIGN_COVERS.has(book.id);
  const pinned =
    book.id !== undefined
      ? (REVIEWED_FOREIGN_COVERS.get(book.id) ?? null)
      : null;
  const coverLanguage = cover?.language ?? null;
  const out: Curated = { reasons: [] };
  // Hardcover's language tags are often wrong ("El Libro del Cementerio"
  // tagged English), so the edition must also LOOK like a clean English
  // title before we take anything from it.
  const enTitle = english ? cleanEditionTitle(english.title) : null;
  const usable =
    english !== null &&
    english.usersCount >= MIN_EDITION_READERS &&
    enTitle !== null &&
    looksEnglishTitle(enTitle);

  let sloppy = false;
  if (hasNonLatin(book.title)) {
    sloppy = true;
    if (usable) {
      out.title = enTitle;
      out.reasons.push("non-Latin title → English edition title");
    }
  } else if (looksForeignTitle(book.title)) {
    sloppy = true;
    if (usable && !sharesWords(book.title, enTitle)) {
      out.title = enTitle;
      out.reasons.push("translated title → English edition title");
    }
  }
  const base = out.title ?? book.title;
  if (isSentenceCase(base)) {
    out.title = titleCase(base);
    out.reasons.push("title case");
    sloppy = true;
  }

  const sameWork = usable && sharesWords(out.title ?? book.title, enTitle);
  const coverIsForeign =
    coverLanguage !== null && coverLanguage.toLowerCase() !== "english";
  const coverIsUnknown =
    coverLanguage === null && coverEditionId(book.coverUrl) === null;
  const coverIsObscure =
    cover !== null &&
    cover.language === null &&
    cover.usersCount <= ORPHAN_MAX_READERS &&
    english !== null &&
    english.usersCount >= POPULAR_EDITION;
  if (
    sameWork &&
    english.coverUrl &&
    english.coverUrl !== book.coverUrl &&
    (coverIsForeign ||
      reviewed ||
      !book.coverUrl ||
      coverIsObscure ||
      (sloppy && coverIsUnknown))
  ) {
    out.coverUrl = english.coverUrl;
    out.reasons.push(
      coverIsForeign
        ? `${coverLanguage} edition cover → English edition cover`
        : reviewed
          ? "reviewed foreign cover → English edition cover"
          : coverIsObscure
            ? `untagged ${cover.usersCount}-reader edition cover → English edition cover`
            : !book.coverUrl
              ? "missing cover → English edition cover"
              : "odd edition cover → English edition cover",
    );
  }
  if (pinned && pinned !== book.coverUrl) {
    out.coverUrl = pinned;
    out.reasons = [
      ...out.reasons.filter((r) => !r.includes("cover")),
      "reviewed foreign cover → pinned English cover",
    ];
  }
  if (out.title === book.title) delete out.title;
  return out;
}
