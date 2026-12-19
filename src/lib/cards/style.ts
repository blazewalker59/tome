import { FINISH_LABEL } from "./finish";
import type { Finish } from "./types";

export interface FinishStyle {
  /** `.gem` modifier class: a small rotated diamond in the finish colour. */
  gem: string;
  label: string;
  /** Sparkle/glow intensity (0–3) used by the reveal. */
  glow: number;
}

/**
 * Holo Night finish presentation: steel → silver foil → prismatic holo →
 * ember Mythic. A finish belongs to a copy, never to a book.
 */
export const FINISH_STYLES: Record<Finish, FinishStyle> = {
  standard: { gem: "gem gem-standard", label: FINISH_LABEL.standard, glow: 0 },
  foil: { gem: "gem gem-foil", label: FINISH_LABEL.foil, glow: 1 },
  holo: { gem: "gem gem-holo", label: FINISH_LABEL.holo, glow: 2 },
  mythic: { gem: "gem gem-mythic", label: FINISH_LABEL.mythic, glow: 3 },
};

/** The finish of a card as shown: an unowned card is a Standard print. */
export function finishOf(card: { plate?: { finish: Finish } }): Finish {
  return card.plate?.finish ?? "standard";
}

/**
 * Title-case a kebab-case genre slug for display.
 * `science-fiction` -> `Science Fiction`, `ya` -> `YA`.
 */
const ALL_CAPS = new Set(["ya", "sf", "lgbtq"]);

/**
 * Ingestion paths that can't curate (catalog search, user-built packs,
 * reading-log adds) store `genre = "unknown"` as a sentinel for admins to
 * sweep. It is bookkeeping, not a genre: never print it on a card.
 */
export const UNCURATED_GENRE = "unknown";

export function isUncuratedGenre(genre: string | null | undefined): boolean {
  const g = genre?.trim().toLowerCase() ?? "";
  return g === "" || g === UNCURATED_GENRE;
}

/** Join display fragments with " · ", skipping empty ones. */
export function joinMeta(
  ...parts: Array<string | number | null | undefined | false>
): string {
  return parts
    .filter((p) => p !== null && p !== undefined && p !== false && p !== "")
    .join(" · ");
}

export function formatGenre(genre: string): string {
  if (isUncuratedGenre(genre)) return "";
  return genre
    .split("-")
    .map((word) => {
      if (ALL_CAPS.has(word.toLowerCase())) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

/**
 * Three-letter set/genre code printed on the card's type line, e.g.
 * `science-fiction` → `SCI`, `literary-fiction` → `LIT`. Pure display.
 */
const GENRE_CODES: Readonly<Record<string, string>> = {
  fantasy: "FAN",
  "science-fiction": "SCI",
  "sci-fi": "SCI",
  nonfiction: "NON",
  romance: "ROM",
  "literary-fiction": "LIT",
  literary: "LIT",
  "historical-fiction": "HIS",
  mystery: "MYS",
  thriller: "THR",
  horror: "HOR",
  memoir: "MEM",
  biography: "BIO",
  poetry: "POE",
  "graphic-novel": "GRA",
};

export function genreCode(genre: string): string {
  // `TOM` is the house set code: used when there's no genre to abbreviate.
  if (isUncuratedGenre(genre)) return "TOM";
  return (
    GENRE_CODES[genre] ??
    genre
      .replace(/[^a-z]/gi, "")
      .slice(0, 3)
      .toUpperCase()
      .padEnd(3, "X")
  );
}
