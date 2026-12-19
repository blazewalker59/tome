/**
 * How the binder is ordered and narrowed: sort, quick filters, facet counts,
 * and how that state survives in the URL and in local storage. Pure (the
 * storage helpers take a Storage), so it's unit-tested and memoizable.
 */

import type { CardData, Rarity } from "@/lib/cards/types";
import type { CardSource } from "@/db/schema";
import { RARITIES_DESC, RARITY_STYLES, formatGenre } from "@/lib/cards/style";

export type Shelf = "read" | "reading" | "unread";
export type SortKey = "recent" | "rarity" | "title" | "author" | "rating";

export interface BinderQuery {
  sort: SortKey;
  rarity: Array<Rarity>;
  genre: Array<string>;
  author: Array<string>;
  source: Array<CardSource>;
}

export type FacetKey = "rarity" | "genre" | "author" | "source";
export const FACETS: ReadonlyArray<FacetKey> = [
  "rarity",
  "genre",
  "author",
  "source",
];

/**
 * Default: most recent first. The binder grows a few cards a day (the daily,
 * a pack), and what you just got is what you came to look at. On the Read
 * shelf "recent" means recently read.
 */
export const DEFAULT_QUERY: BinderQuery = {
  sort: "recent",
  rarity: [],
  genre: [],
  author: [],
  source: [],
};

export const SORT_LABEL: Record<SortKey, string> = {
  recent: "Recent",
  rarity: "Rarity",
  title: "Title",
  author: "Author",
  rating: "My rating",
};

/** Your rating only exists on books you've read. */
export function sortsFor(shelf: Shelf): Array<SortKey> {
  return shelf === "read"
    ? ["recent", "rarity", "title", "author", "rating"]
    : ["recent", "rarity", "title", "author"];
}

export const SOURCE_LABEL: Record<CardSource, string> = {
  import: "Hardcover",
  pack: "Packs",
  daily: "Daily",
};

const SOURCES: ReadonlyArray<CardSource> = ["import", "daily", "pack"];
const SORTS: ReadonlyArray<SortKey> = [
  "recent",
  "rarity",
  "title",
  "author",
  "rating",
];

// ── URL ────────────────────────────────────────────────────────────────

function list(v: unknown): Array<string> {
  if (Array.isArray(v))
    return v.filter((x): x is string => typeof x === "string" && x !== "");
  if (typeof v === "string" && v !== "") return [v];
  return [];
}

/** Read a query from search params, dropping anything unknown. */
export function parseQuery(search: Record<string, unknown>): BinderQuery {
  const sort = SORTS.includes(search.sort as SortKey)
    ? (search.sort as SortKey)
    : "recent";
  return {
    sort,
    rarity: list(search.rarity).filter((r): r is Rarity =>
      (RARITIES_DESC as Array<string>).includes(r),
    ),
    genre: [...new Set(list(search.genre))],
    author: [...new Set(list(search.author))],
    source: list(search.source).filter((s): s is CardSource =>
      (SOURCES as Array<string>).includes(s),
    ),
  };
}

/** Search params for a query; defaults are omitted so plain /binder stays clean. */
export function toSearch(
  q: BinderQuery,
): Partial<Record<keyof BinderQuery, unknown>> {
  const out: Partial<Record<keyof BinderQuery, unknown>> = {};
  if (q.sort !== "recent") out.sort = q.sort;
  for (const f of FACETS) if (q[f].length) out[f] = [...q[f]];
  return out;
}

export function activeFilters(q: BinderQuery): number {
  return FACETS.reduce((n, f) => n + q[f].length, 0);
}

export function isDefault(q: BinderQuery): boolean {
  return q.sort === "recent" && activeFilters(q) === 0;
}

export function toggle<TFacet extends FacetKey>(
  q: BinderQuery,
  facet: TFacet,
  value: BinderQuery[TFacet][number],
): BinderQuery {
  const cur = q[facet] as Array<string>;
  const next = cur.includes(value as string)
    ? cur.filter((v) => v !== value)
    : [...cur, value as string];
  return { ...q, [facet]: next };
}

export function clearFilters(q: BinderQuery): BinderQuery {
  return { ...q, rarity: [], genre: [], author: [], source: [] };
}

// ── Filtering and sorting ──────────────────────────────────────────────

function matches(card: CardData, q: BinderQuery, skip?: FacetKey): boolean {
  if (skip !== "rarity" && q.rarity.length && !q.rarity.includes(card.rarity))
    return false;
  if (skip !== "genre" && q.genre.length && !q.genre.includes(card.genre))
    return false;
  if (
    skip !== "author" &&
    q.author.length &&
    !card.authors.some((a) => q.author.includes(a))
  )
    return false;
  const origin = card.plate?.origin;
  if (
    skip !== "source" &&
    q.source.length &&
    !(origin && q.source.includes(origin))
  )
    return false;
  return true;
}

const RANK: Record<Rarity, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  foil: 3,
  legendary: 4,
};

/** "The Hobbit" files under H. */
export function titleKey(title: string): string {
  return title.replace(/^(the|a|an)\s+/i, "").toLowerCase();
}

/** "Ursula K. Le Guin" → "le guin ursula k." (surname first, particles kept). */
export function authorKey(name: string | undefined): string {
  if (!name) return "￿";
  const parts = name.trim().split(/\s+/);
  let i = parts.length - 1;
  while (i > 0 && /^(le|la|de|van|von|der|du|di|da)$/i.test(parts[i - 1]!)) i--;
  return [...parts.slice(i), ...parts.slice(0, i)].join(" ").toLowerCase();
}

function byTitle(a: CardData, b: CardData) {
  return titleKey(a.title).localeCompare(titleKey(b.title));
}

function recentKey(card: CardData, shelf: Shelf): number {
  const p = card.plate;
  if (shelf === "read") return p?.boundAt ?? p?.acquiredAt ?? 0;
  return p?.acquiredAt ?? 0;
}

export function sortCards(
  cards: ReadonlyArray<CardData>,
  sort: SortKey,
  shelf: Shelf,
): Array<CardData> {
  const out = [...cards];
  switch (sort) {
    case "recent":
      return out.sort(
        (a, b) => recentKey(b, shelf) - recentKey(a, shelf) || byTitle(a, b),
      );
    case "rarity":
      return out.sort(
        (a, b) => RANK[b.rarity] - RANK[a.rarity] || byTitle(a, b),
      );
    case "title":
      return out.sort(byTitle);
    case "author":
      return out.sort(
        (a, b) =>
          authorKey(a.authors[0]).localeCompare(authorKey(b.authors[0])) ||
          byTitle(a, b),
      );
    case "rating":
      return out.sort(
        (a, b) =>
          (b.plate?.rating ?? -1) - (a.plate?.rating ?? -1) || byTitle(a, b),
      );
  }
}

export function applyQuery(
  cards: ReadonlyArray<CardData>,
  q: BinderQuery,
  shelf: Shelf,
): Array<CardData> {
  const sort = sortsFor(shelf).includes(q.sort) ? q.sort : "recent";
  return sortCards(
    cards.filter((c) => matches(c, q)),
    sort,
    shelf,
  );
}

export interface Group {
  key: string;
  label: string | null;
  cards: Array<CardData>;
}

/** Rarity order reads best in sections; everything else is one grid. */
export function groupCards(
  sorted: Array<CardData>,
  sort: SortKey,
): Array<Group> {
  if (sort !== "rarity") return [{ key: "all", label: null, cards: sorted }];
  const groups: Array<Group> = [];
  for (const c of sorted) {
    const last = groups[groups.length - 1];
    if (last?.key === c.rarity) last.cards.push(c);
    else
      groups.push({
        key: c.rarity,
        label: RARITY_STYLES[c.rarity].label,
        cards: [c],
      });
  }
  return groups;
}

// ── Facets ─────────────────────────────────────────────────────────────

export interface FacetOption {
  value: string;
  label: string;
  /** Cards on this shelf that would show if you added this value. */
  count: number;
  on: boolean;
}

/**
 * Options come from the cards you actually own on this shelf. Each count is
 * computed with the *other* facets applied, so you never tap into nothing;
 * selected values stay listed even at zero so they can be turned off.
 */
export function facetOptions(
  cards: ReadonlyArray<CardData>,
  q: BinderQuery,
  facet: FacetKey,
): Array<FacetOption> {
  const counts = new Map<string, number>();
  for (const c of cards) {
    if (!matches(c, q, facet)) continue;
    const values =
      facet === "rarity"
        ? [c.rarity]
        : facet === "genre"
          ? [c.genre]
          : facet === "author"
            ? [...new Set(c.authors)]
            : c.plate?.origin
              ? [c.plate.origin]
              : [];
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const selected = q[facet] as Array<string>;
  for (const v of selected) if (!counts.has(v)) counts.set(v, 0);
  const label = (v: string) =>
    facet === "rarity"
      ? RARITY_STYLES[v as Rarity].label
      : facet === "genre"
        ? formatGenre(v) || "Other"
        : facet === "source"
          ? SOURCE_LABEL[v as CardSource]
          : v;
  const opts = [...counts].map(([value, count]) => ({
    value,
    label: label(value),
    count,
    on: selected.includes(value),
  }));
  if (facet === "rarity")
    return opts.sort(
      (a, b) => RANK[b.value as Rarity] - RANK[a.value as Rarity],
    );
  if (facet === "source")
    return opts.sort(
      (a, b) =>
        SOURCES.indexOf(a.value as CardSource) -
        SOURCES.indexOf(b.value as CardSource),
    );
  if (facet === "author")
    return opts.sort(
      (a, b) =>
        b.count - a.count ||
        authorKey(a.value).localeCompare(authorKey(b.value)),
    );
  return opts.sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label),
  );
}

// ── Persistence ────────────────────────────────────────────────────────

export const STORAGE_KEY = "tome:binder:v1";

export interface SavedView {
  tab: Shelf;
  query: BinderQuery;
}

export function saveView(
  storage: Pick<Storage, "setItem"> | null | undefined,
  view: SavedView,
): void {
  try {
    storage?.setItem(
      STORAGE_KEY,
      JSON.stringify({ tab: view.tab, ...toSearch(view.query) }),
    );
  } catch {
    /* private mode, quota: the URL still carries it */
  }
}

export function loadView(
  storage: Pick<Storage, "getItem"> | null | undefined,
): SavedView | null {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const tab: Shelf =
      obj.tab === "reading" || obj.tab === "unread" ? obj.tab : "read";
    return { tab, query: parseQuery(obj) };
  } catch {
    return null;
  }
}
