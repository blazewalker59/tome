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

/** Popular enough that its title/cover is the book as readers know it. */
export const MIN_EDITION_READERS = 10;

/**
 * Decide the fix. `coverLanguage` is the language of the edition the
 * current cover came from, when Hardcover says (null: unknown source).
 */
export function curate(
  book: { title: string; coverUrl: string | null },
  english: EnglishEdition | null,
  coverLanguage: string | null,
): Curated {
  const out: Curated = { reasons: [] };
  const trusted = english && english.usersCount >= MIN_EDITION_READERS;
  const enTitle = english ? cleanEditionTitle(english.title) : null;

  let foreign = false;
  if (hasNonLatin(book.title)) {
    foreign = true;
    if (enTitle && !hasNonLatin(enTitle)) {
      out.title = enTitle;
      out.reasons.push("non-Latin title → English edition title");
    }
  } else if (
    trusted &&
    enTitle &&
    !hasNonLatin(enTitle) &&
    !sharesWords(book.title, enTitle)
  ) {
    foreign = true;
    out.title = enTitle;
    out.reasons.push("translated title → English edition title");
  }
  const base = out.title ?? book.title;
  if (isSentenceCase(base)) {
    out.title = titleCase(base);
    out.reasons.push("title case");
    foreign = true; // sloppy record: trust its cover less too
  }

  const coverIsForeign =
    coverLanguage !== null && coverLanguage.toLowerCase() !== "english";
  const coverIsUnknown =
    coverLanguage === null && coverEditionId(book.coverUrl) === null;
  if (
    english?.coverUrl &&
    english.coverUrl !== book.coverUrl &&
    (coverIsForeign ||
      !book.coverUrl ||
      (foreign && (coverIsUnknown || trusted)))
  ) {
    out.coverUrl = english.coverUrl;
    out.reasons.push(
      coverIsForeign
        ? `${coverLanguage} edition cover → English edition cover`
        : !book.coverUrl
          ? "missing cover → English edition cover"
          : "odd edition cover → English edition cover",
    );
  }
  if (out.title === book.title) delete out.title;
  return out;
}
