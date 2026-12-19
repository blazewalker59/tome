/**
 * How the binder is ordered and narrowed: sort, quick filters, facet counts,
 * and how that state survives in the URL and in local storage. Pure (the
 * storage helpers take a Storage), so it's unit-tested and memoizable.
 */

import type { CardData, Finish } from "@/lib/cards/types";
import type { CardSource } from "@/db/schema";
import { FINISH_STYLES, finishOf, formatGenre } from "@/lib/cards/style";
import { FINISHES_DESC, FINISH_RANK } from "@/lib/cards/finish";

export type Shelf = "read" | "reading" | "unread";
export type SortKey = "recent" | "finish" | "title" | "author" | "rating";

export interface BinderQuery {
  sort: SortKey;
  finish: Array<Finish>;
  set: Array<string>;
  genre: Array<string>;
  author: Array<string>;
  source: Array<CardSource>;
}

export type FacetKey = "finish" | "set" | "genre" | "author" | "source";
export const FACETS: ReadonlyArray<FacetKey> = [
  "finish",
  "set",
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
  finish: [],
  set: [],
  genre: [],
  author: [],
  source: [],
};

export const SORT_LABEL: Record<SortKey, string> = {
  recent: "Recent",
  finish: "Finish",
  title: "Title",
  author: "Author",
  rating: "My rating",
};

/** Your rating only exists on books you've read. */
export function sortsFor(shelf: Shelf): Array<SortKey> {
  return shelf === "read"
    ? ["recent", "finish", "title", "author", "rating"]
    : ["recent", "finish", "title", "author"];
}

export const SOURCE_LABEL: Record<CardSource, string> = {
  import: "Hardcover",
  pack: "Packs",
  daily: "Daily",
};

const SOURCES: ReadonlyArray<CardSource> = ["import", "daily", "pack"];
const SORTS: ReadonlyArray<SortKey> = [
  "recent",
  "finish",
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
    finish: list(search.finish).filter((r): r is Finish =>
      (FINISHES_DESC as Array<string>).includes(r),
    ),
    set: [...new Set(list(search.set))].filter((x) => /^[a-z-]{2,40}$/.test(x)),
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
  return { ...q, finish: [], set: [], genre: [], author: [], source: [] };
}

// ── Filtering and sorting ──────────────────────────────────────────────

function matches(card: CardData, q: BinderQuery, skip?: FacetKey): boolean {
  if (
    skip !== "finish" &&
    q.finish.length &&
    !q.finish.includes(finishOf(card))
  )
    return false;
  if (
    skip !== "set" &&
    q.set.length &&
    !(card.set && q.set.includes(card.set.slug))
  )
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

const RANK = FINISH_RANK;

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
    case "finish":
      return out.sort(
        (a, b) => RANK[finishOf(b)] - RANK[finishOf(a)] || byTitle(a, b),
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

/** Finish order reads best in sections; everything else is one grid. */
export function groupCards(
  sorted: Array<CardData>,
  sort: SortKey,
): Array<Group> {
  if (sort !== "finish") return [{ key: "all", label: null, cards: sorted }];
  const groups: Array<Group> = [];
  for (const c of sorted) {
    const last = groups[groups.length - 1];
    if (last?.key === finishOf(c)) last.cards.push(c);
    else
      groups.push({
        key: finishOf(c),
        label: FINISH_STYLES[finishOf(c)].label,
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
  const setNames = new Map<string, string>();
  for (const c of cards) {
    if (c.set) setNames.set(c.set.slug, c.set.name);
    if (!matches(c, q, facet)) continue;
    const values =
      facet === "finish"
        ? [finishOf(c)]
        : facet === "set"
          ? c.set
            ? [c.set.slug]
            : []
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
    facet === "finish"
      ? FINISH_STYLES[v as Finish].label
      : facet === "set"
        ? (setNames.get(v) ?? v)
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
  if (facet === "finish")
    return opts.sort(
      (a, b) => RANK[b.value as Finish] - RANK[a.value as Finish],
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
