import type { Rarity } from "./types";

export interface RarityStyle {
  /** Tailwind classes for a rarity-colored ring around a thumbnail/tile. */
  ring: string;
  /** Soft tinted background for rarity chips. */
  gemBg: string;
  /** Text color for rarity chips. */
  gemText: string;
  /** `.gem` modifier class — a small rotated diamond in the rarity color. */
  gem: string;
  /** Label shown in the UI. */
  label: string;
  /** Sparkle/glow intensity (0–4) used by the rip animation. */
  glow: number;
}

/**
 * Holo Night rarity presentation.
 *
 * IMPORTANT — presentation only. The stored rarity values (`common` …
 * `legendary`) and everything that depends on them — the global bucketing in
 * `rarity.ts`, the pull weights in `pull.ts`, pack composition rules, dupe
 * refunds — are untouched. "Holo Foil" and "Mythic" are display names for the
 * existing `foil` and `legendary` tiers, not new tiers. Mythic's "1%" framing
 * is true of the catalog (legendary is the top 1% by score, see `rarity.ts`);
 * it is NOT a pull rate, and the UI must never present it as one.
 *
 * Progression: steel → mint → gold → prismatic holo → ember.
 */
export const RARITY_STYLES: Record<Rarity, RarityStyle> = {
  common: {
    ring: "ring-1 ring-[color:var(--rarity-common)]",
    gemBg: "bg-[color:var(--rarity-common-soft)]",
    gemText: "text-[color:var(--rarity-common)]",
    gem: "gem gem-common",
    label: "Common",
    glow: 0,
  },
  uncommon: {
    ring: "ring-2 ring-[color:var(--rarity-uncommon)]",
    gemBg: "bg-[color:var(--rarity-uncommon-soft)]",
    gemText: "text-[color:var(--rarity-uncommon)]",
    gem: "gem gem-uncommon",
    label: "Uncommon",
    glow: 1,
  },
  rare: {
    ring: "ring-2 ring-[color:var(--rarity-rare)]",
    gemBg: "bg-[color:var(--rarity-rare-soft)]",
    gemText: "text-[color:var(--rarity-rare)]",
    gem: "gem gem-rare",
    label: "Rare",
    glow: 2,
  },
  foil: {
    ring: "ring-2 ring-[color:var(--rarity-foil)]",
    gemBg: "bg-[color:var(--rarity-foil-soft)]",
    gemText: "text-[color:var(--rarity-foil)]",
    gem: "gem gem-foil",
    label: "Holo Foil",
    glow: 3,
  },
  legendary: {
    ring: "ring-[3px] ring-[color:var(--rarity-legendary)]",
    gemBg: "bg-[color:var(--rarity-legendary-soft)]",
    gemText: "text-[color:var(--rarity-legendary)]",
    gem: "gem gem-legendary",
    label: "Mythic",
    glow: 4,
  },
};

/** Rarities from rarest to most common — the order collectors scan in. */
export const RARITIES_DESC: ReadonlyArray<Rarity> = [
  "legendary",
  "foil",
  "rare",
  "uncommon",
  "common",
];

/**
 * Title-case a kebab-case genre slug for display.
 * `science-fiction` -> `Science Fiction`, `ya` -> `YA`.
 */
const ALL_CAPS = new Set(["ya", "sf", "lgbtq"]);

export function formatGenre(genre: string): string {
  if (!genre) return "";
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
  if (!genre) return "TOM";
  return (
    GENRE_CODES[genre] ??
    genre
      .replace(/[^a-z]/gi, "")
      .slice(0, 3)
      .toUpperCase()
      .padEnd(3, "X")
  );
}
