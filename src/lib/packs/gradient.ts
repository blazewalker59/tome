/**
 * Per-pack booster palette.
 *
 * Every pack renders as a crimped foil booster (see `components/Booster`).
 * The pouch is a two-stop gradient with the holo spectrum blended over it;
 * this module picks the two stops. Editorial packs get bespoke, genre-coded
 * palettes so the /rip carousel reads as a spectrum rather than five
 * identical wrappers. The mapping is keyed by the pack's primary genre tag
 * (the first entry in `packs.genre_tags`, admin-editable), so renaming a
 * starter pack doesn't lose its art and a user-built pack tagged `fantasy`
 * inherits the same palette.
 *
 * Slug-keyed palettes are a back-compat fallback for the five original
 * starter packs in case an editor clears their tags. Anything else falls
 * through to the default violet→pink pouch.
 *
 * Shape:
 *   - `from` / `to` — the pouch's two gradient stops.
 *   - `background`  — the full CSS gradient, for non-booster surfaces
 *                     (feed tiles, avatars) that want the same color.
 *   - `glowColor`   — single color for the ambient glow behind a booster.
 */

export interface PackGradient {
  readonly from: string;
  readonly to: string;
  /** Full CSS value for `style={{ background }}`. */
  readonly background: string;
  /** Single color used inside the outer `boxShadow` glow. */
  readonly glowColor: string;
}

function palette(from: string, to: string): PackGradient {
  return {
    from,
    to,
    background: `linear-gradient(165deg, ${from} 0%, ${to} 100%)`,
    glowColor: `color-mix(in oklab, ${to} 55%, transparent)`,
  };
}

/** Default pouch — used for user-authored packs with unrecognized tags. */
const DEFAULT_PACK_GRADIENT: PackGradient = palette("#5b2bd6", "#ff4fa3");

/**
 * Per-genre palettes — the primary mapping. Keys match the normalized
 * kebab-case genre tags admins type into the pack form
 * (`normalizePackGenreTags` in src/server/catalog.ts).
 *
 *   - fantasy    → ultraviolet → magenta
 *   - sci-fi     → cobalt → cyan
 *   - nonfiction → ember → gold
 *   - romance    → raspberry → blush
 *   - literary   → teal → volt
 */
const PACK_GRADIENTS_BY_GENRE: Readonly<Record<string, PackGradient>> = {
  fantasy: palette("#5b2bd6", "#ff4fa3"),
  "sci-fi": palette("#0b4fd6", "#3df0ff"),
  nonfiction: palette("#c2410c", "#ffc93d"),
  romance: palette("#c2185b", "#ffa3c8"),
  literary: palette("#0b7a5e", "#c6ff3d"),
};

const PACK_GRADIENTS_BY_SLUG: Readonly<Record<string, PackGradient>> = {
  "modern-fantasy-starter": PACK_GRADIENTS_BY_GENRE.fantasy!,
  "modern-sci-fi-starter": PACK_GRADIENTS_BY_GENRE["sci-fi"]!,
  "modern-nonfiction-starter": PACK_GRADIENTS_BY_GENRE.nonfiction!,
  "modern-romance-starter": PACK_GRADIENTS_BY_GENRE.romance!,
  "modern-realist-fiction-starter": PACK_GRADIENTS_BY_GENRE.literary!,
};

/**
 * Resolve a pack's booster palette. Always returns a valid `PackGradient`.
 * Lookup order: `genreTags[0]` → `slug` → default. Both inputs are
 * permissive so callers can pass whatever they have.
 */
export function packGradient(
  slug: string | null | undefined,
  genreTags?: ReadonlyArray<string> | null,
): PackGradient {
  const primaryGenre = genreTags?.[0];
  if (primaryGenre && PACK_GRADIENTS_BY_GENRE[primaryGenre]) {
    return PACK_GRADIENTS_BY_GENRE[primaryGenre];
  }
  if (slug && PACK_GRADIENTS_BY_SLUG[slug]) {
    return PACK_GRADIENTS_BY_SLUG[slug];
  }
  return DEFAULT_PACK_GRADIENT;
}
