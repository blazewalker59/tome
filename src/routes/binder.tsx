import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  createFileRoute,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import { ArrowDownUp, Check, ChevronDown, Download, X } from "lucide-react";
import type { ReactNode } from "react";
import type { CardData, Finish } from "@/lib/cards/types";
import type {
  BinderQuery,
  FacetKey,
  Shelf,
  SortKey,
} from "@/lib/cards/binder-view";
import { Card } from "@/components/cards/Card";
import { Sheet } from "@/components/Sheet";
import { FINISH_STYLES } from "@/lib/cards/style";
import {
  SORT_LABEL,
  activeFilters,
  applyQuery,
  clearFilters,
  facetOptions,
  groupCards,
  isDefault,
  loadView,
  parseQuery,
  saveView,
  sortsFor,
  toSearch,
  toggle,
} from "@/lib/cards/binder-view";
import { getBinderFn } from "@/server/cards";

/**
 * /binder — the collection. Three shelves as three equal tiles (they're the
 * tabs): Read, Reading, Unread. Under them, one row of quick controls: sort,
 * Set / Genre / Author / Source pickers (bottom sheets with counts), and finish as
 * one-tap chips. Everything lives in the URL (back keeps it) and the last
 * view is remembered for next time. Newest first by default.
 */

type Search = Partial<Record<keyof BinderQuery, unknown>> & { tab?: Shelf };

export const Route = createFileRoute("/binder")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = { ...toSearch(parseQuery(s)) };
    if (s.tab === "reading" || s.tab === "unread") out.tab = s.tab;
    return out;
  },
  loader: async () => {
    try {
      return { binder: await getBinderFn() };
    } catch {
      throw redirect({ to: "/sign-in", search: { redirect: "/binder" } });
    }
  },
  component: BinderPage,
});

const PAGE = 48;

function monthYear(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

/** One line under a card, only when it says something the grid doesn't. */
function caption(card: CardData, tab: Shelf, sort: SortKey): string | null {
  const p = card.plate;
  if (sort === "author") return card.authors[0] ?? null;
  if (sort === "rating")
    return p?.rating ? `${"★".repeat(Math.round(p.rating))}` : "Unrated";
  if (tab === "read" && p && sort !== "finish") {
    const when = p.boundAt ? monthYear(p.boundAt) : "Before Tome";
    return p.readerNumber ? `#${p.readerNumber} · ${when}` : when;
  }
  return null;
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function BinderPage() {
  const { binder } = Route.useLoaderData();
  const search = Route.useSearch();
  const tab: Shelf = search.tab ?? "read";
  const query = useMemo(() => parseQuery(search), [search]);
  const navigate = useNavigate({ from: Route.fullPath });
  const [sheet, setSheet] = useState<FacetKey | "sort" | null>(null);

  const setView = useCallback(
    (next: { tab?: Shelf; query?: BinderQuery }) => {
      const t = next.tab ?? tab;
      const q = next.query ?? query;
      void navigate({
        search: { ...(t === "read" ? {} : { tab: t }), ...toSearch(q) },
        replace: true,
        resetScroll: false,
      });
    },
    [navigate, tab, query],
  );

  // Coming back to plain /binder restores the last view.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    if (Object.keys(search).length) return;
    const saved = loadView(storage());
    if (saved && (saved.tab !== "read" || !isDefault(saved.query)))
      setView({ tab: saved.tab, query: saved.query });
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (restored.current) saveView(storage(), { tab, query });
  }, [tab, query]);

  const shelves: Array<{ id: Shelf; label: string; cards: Array<CardData> }> = [
    { id: "read", label: "Read", cards: binder.bound },
    { id: "reading", label: "Reading", cards: binder.reading },
    { id: "unread", label: "Unread", cards: binder.proofs },
  ];
  const total =
    binder.bound.length + binder.reading.length + binder.proofs.length;
  const shelfCards = shelves.find((s) => s.id === tab)!.cards;
  const shown = useMemo(
    () => applyQuery(shelfCards, query, tab),
    [shelfCards, query, tab],
  );
  const sort = sortsFor(tab).includes(query.sort) ? query.sort : "recent";
  const groups = useMemo(() => groupCards(shown, sort), [shown, sort]);

  // Incremental rendering: a page at a time as you scroll.
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [tab, query]);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || limit >= shown.length) return;
    const io = new IntersectionObserver(
      ([e]) => e?.isIntersecting && setLimit((l) => l + PAGE),
      { rootMargin: "1200px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [limit, shown.length]);

  return (
    <main className="page-wrap px-4 pb-8 pt-5 sm:pt-10">
      <header className="text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]">
          Ex Libris
        </p>
        <h1 className="display text-holo mt-1.5 text-[2rem] font-black leading-none sm:text-5xl">
          Binder
        </h1>
      </header>

      <div
        role="tablist"
        aria-label="Shelves"
        className="mx-auto mt-5 grid max-w-md grid-cols-3 gap-2"
      >
        {shelves.map((s) => {
          const on = s.id === tab;
          return (
            <button
              key={s.id}
              role="tab"
              aria-selected={on}
              onClick={() => setView({ tab: s.id })}
              className={`rounded-2xl border px-2 py-3 text-center transition ${
                on
                  ? "border-[var(--accent)] bg-[rgba(198,255,61,0.08)]"
                  : "border-[var(--line)] bg-[var(--panel)]"
              }`}
            >
              <span
                className={`display block text-3xl font-black leading-none ${on ? "text-[var(--accent)]" : "text-[var(--text)]"}`}
              >
                {s.cards.length}
              </span>
              <span className="mt-1 block font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-dim)]">
                {s.label}
              </span>
            </button>
          );
        })}
      </div>

      {!binder.imported && (
        <Link
          to="/welcome"
          className="mx-auto mt-3 flex max-w-md items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-muted)] px-4 py-3 no-underline"
        >
          <Download
            aria-hidden
            className="h-5 w-5 shrink-0 text-[var(--accent)]"
          />
          <span className="min-w-0 flex-1 text-[13px] leading-snug text-[var(--text-dim)]">
            <span className="text-[var(--text)]">
              Bring your shelf from Hardcover.
            </span>{" "}
            Every book you&rsquo;ve read becomes your card.
          </span>
        </Link>
      )}

      <Link
        to="/sets"
        className="mx-auto mt-3 flex w-fit items-center gap-1.5 rounded-full border border-[var(--line)] px-3.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-dim)] no-underline"
      >
        Starter sets · your progress →
      </Link>

      {shelfCards.length > 0 && (
        <Controls
          cards={shelfCards}
          query={query}
          sort={sort}
          shown={shown.length}
          onQuery={(q) => setView({ query: q })}
          onOpen={setSheet}
        />
      )}

      {total === 0 ? (
        <Empty>
          Empty for now. Play today&rsquo;s puzzle to keep its books, or open a
          pack.
          <Link
            to="/"
            className="btn-primary mt-4 inline-flex rounded-2xl px-6 text-sm no-underline"
          >
            Play today&rsquo;s puzzle
          </Link>
        </Empty>
      ) : shelfCards.length === 0 ? (
        <Empty>
          {tab === "read"
            ? "Nothing read yet. Start an unread card, finish it, and it binds here."
            : tab === "reading"
              ? "Not reading anything. Open an unread card and start it."
              : "No unread cards. Packs and the daily bring new ones."}
        </Empty>
      ) : shown.length === 0 ? (
        <Empty>
          No cards match these filters.
          <button
            type="button"
            onClick={() => setView({ query: clearFilters(query) })}
            className="btn-secondary mt-4 inline-flex rounded-2xl px-6 text-sm"
          >
            Clear filters
          </button>
        </Empty>
      ) : (
        <div className="mx-auto mt-4 max-w-3xl">
          <Grid groups={groups} limit={limit} tab={tab} sort={sort} />
          {limit < shown.length && <div ref={sentinel} className="h-px" />}
        </div>
      )}

      <SortSheet
        open={sheet === "sort"}
        tab={tab}
        value={sort}
        onPick={(s) => {
          setView({ query: { ...query, sort: s } });
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      {(["set", "genre", "author", "source"] as const).map((f) => (
        <FacetSheet
          key={f}
          open={sheet === f}
          facet={f}
          cards={shelfCards}
          query={query}
          onQuery={(q) => setView({ query: q })}
          onClose={() => setSheet(null)}
        />
      ))}
    </main>
  );
}

const FACET_TITLE: Record<FacetKey, string> = {
  finish: "Finish",
  set: "Set",
  genre: "Genre",
  author: "Author",
  source: "Source",
};

function Controls({
  cards,
  query,
  sort,
  shown,
  onQuery,
  onOpen,
}: {
  cards: Array<CardData>;
  query: BinderQuery;
  sort: SortKey;
  shown: number;
  onQuery: (q: BinderQuery) => void;
  onOpen: (s: FacetKey | "sort") => void;
}) {
  const finishes = useMemo(
    () => facetOptions(cards, query, "finish"),
    [cards, query],
  );
  const sources = useMemo(
    () => facetOptions(cards, query, "source"),
    [cards, query],
  );
  const n = activeFilters(query);
  const chips: Array<{ facet: FacetKey; value: string; label: string }> = [];
  for (const f of ["set", "genre", "author", "source"] as const)
    for (const o of facetOptions(cards, query, f))
      if (o.on) chips.push({ facet: f, value: o.value, label: o.label });

  return (
    <section aria-label="Sort and filter" className="mx-auto mt-4 max-w-3xl">
      {/* Row 1: sort + pickers */}
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        <Pill onClick={() => onOpen("sort")} active={sort !== "recent"}>
          <ArrowDownUp aria-hidden className="h-3.5 w-3.5" />
          {SORT_LABEL[sort]}
        </Pill>
        {(["set", "genre", "author"] as const).map((f) => (
          <Pill
            key={f}
            onClick={() => onOpen(f)}
            active={query[f].length > 0}
            count={query[f].length}
          >
            {FACET_TITLE[f]}
            <ChevronDown aria-hidden className="h-3.5 w-3.5 opacity-70" />
          </Pill>
        ))}
        {sources.length > 1 && (
          <Pill
            onClick={() => onOpen("source")}
            active={query.source.length > 0}
            count={query.source.length}
          >
            Source
            <ChevronDown aria-hidden className="h-3.5 w-3.5 opacity-70" />
          </Pill>
        )}
      </div>

      {/* Row 2: finish, one tap each */}
      {finishes.length > 1 || query.finish.length > 0 ? (
        <div
          className="no-scrollbar -mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4"
          role="group"
          aria-label="Finish"
        >
          {finishes.map((o) => (
            <button
              key={o.value}
              type="button"
              aria-pressed={o.on}
              onClick={() =>
                onQuery(toggle(query, "finish", o.value as Finish))
              }
              className={`chip inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] ${
                o.on
                  ? "border-[var(--text)] bg-[var(--text)] text-[var(--bg)]"
                  : "border-[var(--line)] bg-[var(--panel)] text-[var(--text-dim)]"
              }`}
            >
              <span
                className={`${FINISH_STYLES[o.value as Finish].gem} !h-2 !w-2`}
                aria-hidden
              />
              {o.label}
              <span className="font-mono text-[10px] opacity-70">
                {o.count}
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {/* Active filters + count */}
      {n > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
            {shown} of {cards.length}
          </span>
          {chips.map((c) => (
            <button
              key={`${c.facet}:${c.value}`}
              type="button"
              aria-label={`Remove ${c.label}`}
              onClick={() => onQuery(toggle(query, c.facet, c.value as never))}
              className="inline-flex min-h-[28px] max-w-[11rem] items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface-muted)] py-0.5 pl-2.5 pr-1.5 text-[11px] text-[var(--text)]"
            >
              <span className="truncate">{c.label}</span>
              <X aria-hidden className="h-3 w-3 shrink-0 opacity-70" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => onQuery(clearFilters(query))}
            className="ml-auto min-h-[28px] rounded-full px-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--accent)]"
          >
            Clear all
          </button>
        </div>
      )}
    </section>
  );
}

function Pill({
  children,
  onClick,
  active,
  count = 0,
}: {
  children: ReactNode;
  onClick: () => void;
  active: boolean;
  count?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`chip inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium ${
        active
          ? "border-[var(--accent)] bg-[rgba(198,255,61,0.1)] text-[var(--text)]"
          : "border-[var(--line)] bg-[var(--panel)] text-[var(--text)]"
      }`}
    >
      {children}
      {count > 0 && (
        <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[var(--accent)] px-1 font-mono text-[10px] font-bold text-[var(--on-accent)]">
          {count}
        </span>
      )}
    </button>
  );
}

function SortSheet({
  open,
  tab,
  value,
  onPick,
  onClose,
}: {
  open: boolean;
  tab: Shelf;
  value: SortKey;
  onPick: (s: SortKey) => void;
  onClose: () => void;
}) {
  const hint: Record<SortKey, string> = {
    recent: tab === "read" ? "Most recently read first" : "Newest first",
    finish: "Mythic down to Standard, in sections",
    title: "A to Z, ignoring “The”",
    author: "By surname",
    rating: "Your stars, highest first",
  };
  return (
    <Sheet open={open} title="Sort" onClose={onClose}>
      <ul className="space-y-1.5 pb-2">
        {sortsFor(tab).map((s) => (
          <li key={s}>
            <button
              type="button"
              aria-pressed={s === value}
              onClick={() => onPick(s)}
              className={`flex min-h-[52px] w-full items-center justify-between rounded-2xl border px-4 text-left ${
                s === value
                  ? "border-[var(--accent)] bg-[rgba(198,255,61,0.08)]"
                  : "border-[var(--line)] bg-[var(--panel)]"
              }`}
            >
              <span>
                <span className="block text-[15px] font-medium text-[var(--text)]">
                  {SORT_LABEL[s]}
                </span>
                <span className="block text-[12px] text-[var(--text-dim)]">
                  {hint[s]}
                </span>
              </span>
              {s === value && (
                <Check aria-hidden className="h-4 w-4 text-[var(--accent)]" />
              )}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function FacetSheet({
  open,
  facet,
  cards,
  query,
  onQuery,
  onClose,
}: {
  open: boolean;
  facet: FacetKey;
  cards: Array<CardData>;
  query: BinderQuery;
  onQuery: (q: BinderQuery) => void;
  onClose: () => void;
}) {
  const options = useMemo(
    () => (open ? facetOptions(cards, query, facet) : []),
    [open, cards, query, facet],
  );
  const count = useMemo(
    () => (open ? applyQuery(cards, query, "unread").length : 0),
    [open, cards, query],
  );
  return (
    <Sheet
      open={open}
      title={FACET_TITLE[facet]}
      onClose={onClose}
      footer={
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={query[facet].length === 0}
            onClick={() => onQuery({ ...query, [facet]: [] })}
            className="btn-secondary rounded-2xl px-4 text-sm disabled:opacity-40"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn-primary flex-1 rounded-2xl px-4 text-sm"
          >
            Show {count} {count === 1 ? "card" : "cards"}
          </button>
        </div>
      }
    >
      <div
        className="flex flex-wrap gap-2 pb-2"
        role="group"
        aria-label={FACET_TITLE[facet]}
      >
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.on}
            onClick={() => onQuery(toggle(query, facet, o.value as never))}
            className={`chip inline-flex max-w-full items-center gap-1.5 rounded-full border px-3.5 text-[13px] ${
              o.on
                ? "border-[var(--text)] bg-[var(--text)] text-[var(--bg)]"
                : o.count === 0
                  ? "border-[var(--line)] text-[var(--text-faint)]"
                  : "border-[var(--line)] bg-[var(--panel)] text-[var(--text)]"
            }`}
          >
            <span className="truncate">{o.label}</span>
            <span className="font-mono text-[10px] opacity-60">{o.count}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

const Grid = memo(function Grid({
  groups,
  limit,
  tab,
  sort,
}: {
  groups: ReturnType<typeof groupCards>;
  limit: number;
  tab: Shelf;
  sort: SortKey;
}) {
  let left = limit;
  return (
    <>
      {groups.map((g) => {
        if (left <= 0) return null;
        const cards = g.cards.slice(0, left);
        left -= cards.length;
        return (
          <section key={g.key} className={g.label ? "mt-5 first:mt-0" : ""}>
            {g.label && (
              <h2 className="mb-2 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text-dim)]">
                <span
                  className={`${FINISH_STYLES[g.key as Finish].gem} !h-2 !w-2`}
                  aria-hidden
                />
                {g.label}
                <span className="text-[var(--text-faint)]">
                  {g.cards.length}
                </span>
              </h2>
            )}
            <ul className="grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-5">
              {cards.map((c) => (
                <Tile key={c.id} card={c} caption={caption(c, tab, sort)} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
});

const Tile = memo(function Tile({
  card,
  caption: text,
}: {
  card: CardData;
  caption: string | null;
}) {
  return (
    <li className="[contain-intrinsic-size:auto_220px] [content-visibility:auto]">
      <Link
        to="/card/$id"
        params={{ id: String(card.id) }}
        aria-label={card.title}
        className="block no-underline transition active:scale-[0.98]"
      >
        <Card
          card={card}
          interactive={false}
          coverLoading="lazy"
          className="w-full"
        />
        {text && (
          <span className="mt-1.5 block truncate text-center font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-faint)]">
            {text}
          </span>
        )}
      </Link>
    </li>
  );
});

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto mt-6 max-w-md rounded-3xl border border-dashed border-[var(--line)] p-6 text-center text-sm leading-relaxed text-[var(--text-dim)]">
      {children}
    </div>
  );
}
