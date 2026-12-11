import { useEffect, useMemo, useState } from "react";
import {
  Link,
  createFileRoute,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import { ChevronDown, Info } from "lucide-react";
import type { CardData } from "@/lib/cards/types";
import type { BookRow } from "@/lib/cards/book-to-card";
import type { PackManifestEntry } from "@/server/collection";
import type { GroupBy } from "@/lib/cards/filter";
import { Card } from "@/components/cards/Card";
import { boosterTitle } from "@/components/Booster";
import { RARITY_STYLES } from "@/lib/cards/style";
import { CoverImage } from "@/components/CoverImage";
import { PackContentsSheet } from "@/components/PackContentsSheet";
import { RarityGemRow } from "@/components/RarityGemRow";
import { bookRowToCardData } from "@/lib/cards/book-to-card";
import { groupCards, rarityCounts, sortCards } from "@/lib/cards/filter";
import { getCollectionFn, getPackBooksByIdsFn } from "@/server/collection";

/**
 * Collection route.
 *
 * Loader fetches the user's collection (owned books inlined on the
 * payload via a server-side join). Unauth'd users are redirected to
 * sign-in because a collection requires an account.
 *
 * The page is organised around a single top-level pivot — "view" — that
 * switches between a flat grid and four grouped modes (pack / author /
 * rarity / genre). Filters used to live alongside search but proved
 * redundant once grouping moved to top-level: users either want "all"
 * or "just one bucket", and search covers the long-tail case. Keeping
 * the toolbar to two controls (search, group) also matches the
 * available horizontal real estate on a phone without a second row.
 *
 * State persistence: `view` and `q` (search) are mirrored to the URL
 * via TanStack Router's `validateSearch`. Neither is required —
 * defaults stay out of the URL so a plain `/collection` link looks
 * clean. This makes "grouped by rarity" and similar views shareable
 * (copy the URL) and browser-history friendly (back arrow restores the
 * prior view). A legacy `sort` param is still accepted (and ignored)
 * so old bookmarks don't 404 on validation. */

// Accepted values, declared once so `validateSearch` and the UI stay
// aligned. The `as const` lets us derive the union type directly.
const VIEW_VALUES = ["all", "pack", "author", "rarity", "genre"] as const;

interface CollectionSearch {
  /** Grouping pivot. Defaults to `pack` — packs are the primary
   *  mental model for the collection (each one was rolled as a unit
   *  and has its own rarity breakdown + contents sheet), so opening
   *  /library/collection lands on the by-pack view rather than a
   *  flat grid. Omitted from the URL when at default so a plain
   *  `/library/collection` link stays clean. */
  view?: GroupBy;
  /** Legacy sort param. The UI no longer exposes a sort control — a
   *  single implicit "newest first" order covers the entire page — but
   *  we still parse and preserve the param so old bookmarks and shared
   *  links don't 404 on validation. Values are accepted silently and
   *  have no runtime effect. */
  sort?: "newest" | "rarity" | "title" | "author";
  /** Case-insensitive search query. Omitted when empty. We use `q`
   *  (not `search`) to keep URLs compact and match convention. */
  q?: string;
  /** Selected set (pack id) in the binder view. Omitted → the first set. */
  set?: string;
}

/**
 * Parse + coerce the raw `?...` params into a typed search object.
 *
 * Accepts anything, returns only valid values. Unknown strings (e.g. a
 * stale link pointing at a view we removed) silently degrade to
 * undefined → the component falls back to its default. This is
 * intentionally forgiving: strict parsing would turn a shared URL into
 * a route error if we ever rename an enum value.
 */
function parseCollectionSearch(raw: Record<string, unknown>): CollectionSearch {
  const out: CollectionSearch = {};

  const view = raw.view;
  if (
    typeof view === "string" &&
    (VIEW_VALUES as ReadonlyArray<string>).includes(view)
  ) {
    out.view = view as GroupBy;
  }

  const sort = raw.sort;
  if (
    typeof sort === "string" &&
    (
      ["newest", "rarity", "title", "author"] as const as ReadonlyArray<string>
    ).includes(sort)
  ) {
    out.sort = sort as "newest" | "rarity" | "title" | "author";
  }

  const q = raw.q;
  if (typeof q === "string" && q.trim().length > 0) {
    // Cap the length — search params round-trip through SSR and we
    // don't want an attacker to stuff a 100kB string into a URL that
    // then ends up in server logs.
    out.q = q.slice(0, 200);
  }

  const set = raw.set;
  if (typeof set === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(set)) {
    out.set = set;
  }

  return out;
}

export const Route = createFileRoute("/library/collection")({
  validateSearch: parseCollectionSearch,
  // Without a staleTime, TanStack Router re-runs the loader on every
  // navigation to this route — including search-param changes like
  // flipping the group-by select. That caused a whole-page flash on
  // every view switch because the route entered its pending state
  // while the collection + manifests refetched, even though neither
  // the loader's inputs nor its outputs depend on the search params.
  //
  // `Infinity` means "never auto-refetch while this route is
  // mounted"; the natural mount cycle (navigating away and back)
  // still refreshes data, and pack-opening / reading-status mutations
  // call `router.invalidate()` explicitly when they need a new fetch.
  staleTime: Infinity,
  loader: async () => {
    const collection = await getCollectionFn();
    if (!collection) {
      throw redirect({ to: "/sign-in" });
    }
    // Second phase — once we know which packs the user has rolled
    // from, batch-fetch their manifests so the per-pack "contents"
    // sheet can show the full book list (owned + unowned) just like
    // /rip does. Kept as a separate request because the first phase
    // already roundtripped and we don't know the IDs until it lands;
    // one additional query at page load is an acceptable cost for
    // the feature and scales linearly with packs-rolled-from rather
    // than books-owned.
    const packIds = Array.from(
      new Set(
        collection.acquisitions
          .map((a) => a.packId)
          .filter((id): id is string => typeof id === "string"),
      ),
    );
    const packManifests = packIds.length
      ? await getPackBooksByIdsFn({ data: { packIds } }).catch(() => ({}))
      : {};
    return { collection, packManifests };
  },
  component: CollectionPage,
});

const VIEW_OPTIONS: Array<{ value: GroupBy; label: string }> = [
  { value: "pack", label: "Sets" },
  { value: "all", label: "All" },
  { value: "author", label: "Author" },
  { value: "rarity", label: "Rarity" },
  { value: "genre", label: "Genre" },
];

// When switching into a grouped view with more than this many groups, we
// default every group to collapsed so the user sees a navigable index
// rather than an endless scroll. Below the threshold the UX is better
// with groups pre-expanded since there isn't much to collapse anyway.
const AUTO_COLLAPSE_THRESHOLD = 4;

function CollectionPage() {
  const { collection, packManifests } = Route.useLoaderData();
  const searchParams = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  // Resolve defaults locally so the render path never has to branch on
  // "is the param present?". The URL stays minimal because we only
  // write non-default values back via `updateSearch`.
  const view: GroupBy = searchParams.view ?? "pack";
  const search = searchParams.q ?? "";

  /**
   * Patch the URL search params. Keys set to `undefined` are removed
   * (TanStack Router's convention). `replace: true` avoids polluting
   * browser history with every keystroke; the back button should step
   * between meaningful states, not typed characters. Use `push` only
   * for the view changes below where a history entry makes sense.
   */
  const updateSearch = (
    patch: Partial<CollectionSearch>,
    options: { replace?: boolean } = {},
  ) => {
    void navigate({
      search: (prev) => {
        const next = { ...prev, ...patch };
        // Strip keys that are at their default value so clean URLs
        // stay clean. `pack` is the default grouping (packs are the
        // primary way users think about their collection — they
        // rolled them as a unit), so `?view=pack` is redundant and
        // gets removed; any other explicit choice stays in the URL.
        if (next.view === "pack") delete next.view;
        if (!next.q) delete next.q;
        return next;
      },
      replace: options.replace ?? false,
      // Opt out of the router's default view transition for these
      // same-route param updates. The global `defaultViewTransition:
      // true` in router.tsx gives a cross-fade on every navigation,
      // which is the right default for page-to-page moves but reads
      // as a "page reloaded" blip when the user is just re-pivoting
      // an already-visible grid (switching group-by, typing in
      // search). A param change isn't a navigation in the user's
      // mental model — it's a filter update — and shouldn't animate.
      viewTransition: false,
    });
  };

  // Local state for the search input so typing feels instant. We only
  // push to the URL on blur / explicit submit — otherwise every
  // keystroke would land in history and (on slow networks) trigger a
  // re-render through the router update cycle.
  const [searchDraft, setSearchDraft] = useState(search);

  // Map the owned books into CardData once per collection payload.
  // The server now inlines the full `BookRow` list on the collection
  // (ordered newest-first by first-acquired), so the page no longer
  // needs a separate editorial-pack fetch to reach `books.*` columns
  // for the grid — every book the user actually owns is already here.
  const { ownedCards, cardById } = useMemo(() => {
    const allCards = collection.ownedBooks.map(bookRowToCardData);
    const byId = new Map(allCards.map((c) => [c.id, c]));
    return {
      ownedCards: allCards,
      cardById: byId,
    };
  }, [collection.ownedBooks]);

  const acquisitionMap = useMemo(() => {
    const m = new Map<
      string,
      { packId: string | null; packName: string; acquiredAt: number }
    >();
    for (const a of collection.acquisitions) {
      m.set(a.bookId, {
        packId: a.packId,
        packName: a.packName,
        acquiredAt: a.acquiredAt,
      });
    }
    return m;
  }, [collection.acquisitions]);

  // Use the URL-synced value (not the draft) for the actual filter so
  // the displayed grid reflects what the URL says. This keeps paste-a-
  // URL behaviour correct: the incoming `?q=gaiman` filters immediately.
  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ownedCards;
    return ownedCards.filter((c) =>
      `${c.title} ${c.authors.join(" ")}`.toLowerCase().includes(q),
    );
  }, [ownedCards, search]);

  const acquiredAt = useMemo(() => {
    const m = new Map<string, number>();
    for (const [id, info] of acquisitionMap) m.set(id, info.acquiredAt);
    return m;
  }, [acquisitionMap]);

  // Sort is no longer user-configurable — the page always shows the
  // freshest acquisitions first. Grouping handles the "see this by
  // rarity / author" use case that a sort control used to cover, and
  // within a group the user cares more about recency than lexical
  // order. Keeping a single implicit order also lets us drop one
  // toolbar control and shorten the filter bar.
  const sorted = useMemo(
    () => sortCards(searched, "newest", { acquiredAt }),
    [searched, acquiredAt],
  );

  // Group ctx: pack grouping needs the (packId, packName) per-book map.
  const groupCtx = useMemo(
    () => ({
      acquisitions: new Map(
        [...acquisitionMap.entries()].map(([id, info]) => [
          id,
          { packId: info.packId, packName: info.packName },
        ]),
      ),
    }),
    [acquisitionMap],
  );

  const groups = useMemo(
    () => groupCards(sorted, view, groupCtx),
    [sorted, view, groupCtx],
  );

  if (ownedCards.length === 0) {
    return <EmptyState />;
  }

  return (
    <>
      {/* Page title + tab row now live in the /library parent
          layout, so this component renders only the collection's
          own UI (view switcher, toolbar, grid). Keeping the
          per-tab surface header-less means the parent can add
          further chrome (breadcrumbs, etc.) without the child
          having to coordinate. */}

      {/* Toolbar — search + view pivot. Sticky on phones so the pivot is
          always a thumb away while scrolling a long binder. */}
      <div className="sticky top-[var(--header-h,64px)] z-30 -mx-4 mb-5 border-b border-[var(--line)] bg-[var(--header-bg)] px-4 py-3 backdrop-blur-xl sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search your binder</span>
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              // Commit to the URL on blur and on Enter — natural "done
              // typing" signals that keep history free of keystrokes.
              onBlur={() =>
                searchDraft !== search &&
                updateSearch({ q: searchDraft || undefined }, { replace: true })
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              placeholder="Search title or author"
              className="input-field min-h-[44px] w-full rounded-2xl px-4 text-sm"
            />
          </label>
          <div
            role="tablist"
            aria-label="Binder view"
            className="view-tabs flex gap-1.5 overflow-x-auto"
          >
            {VIEW_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                role="tab"
                aria-selected={view === o.value}
                onClick={() => updateSearch({ view: o.value })}
                className={`view-tab ${view === o.value ? "is-active" : ""}`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {sorted.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-[var(--line-strong)] py-16 text-center text-sm text-[var(--text-dim)]">
          No cards match &ldquo;{search}&rdquo;.
        </p>
      ) : view === "pack" &&
        !search &&
        Object.keys(packManifests).length > 0 ? (
        <BinderView
          manifests={packManifests}
          ownedBookIds={collection.ownedBookIds}
          selectedSet={searchParams.set}
          onSelectSet={(id) => updateSearch({ set: id }, { replace: true })}
        />
      ) : view === "all" || (view === "pack" && search) ? (
        <CardGrid cards={sorted} cardById={cardById} />
      ) : (
        <GroupedView
          groups={groups}
          view={view}
          cardById={cardById}
          packManifests={packManifests}
          ownedBookIds={collection.ownedBookIds}
        />
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Binder (default "Sets" view)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One set at a time, as a ringed binder: every card in the pack gets a
 * pocket in pack-position order, owned cards fill theirs, missing ones show
 * their collector number and rarity so the gap is something to chase.
 * Desktop splits the set across two facing pages; phones get one page.
 */
function BinderView({
  manifests,
  ownedBookIds,
  selectedSet,
  onSelectSet,
}: {
  manifests: Record<string, PackManifestEntry>;
  ownedBookIds: ReadonlyArray<string>;
  selectedSet: string | undefined;
  onSelectSet: (id: string) => void;
}) {
  const owned = useMemo(() => new Set(ownedBookIds), [ownedBookIds]);
  const sets = useMemo(
    () =>
      Object.entries(manifests)
        .map(([id, m]) => ({
          id,
          name: m.name,
          books: m.books,
          have: m.books.filter((b) => owned.has(b.id)).length,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [manifests, owned],
  );
  const active = sets.find((s) => s.id === selectedSet) ?? sets[0]!;
  const [contentsOpen, setContentsOpen] = useState(false);
  const total = active.books.length;
  const half = Math.ceil(total / 2);
  const pad = String(total).length < 3 ? 3 : String(total).length;
  const pocket = (b: BookRow, i: number) => {
    const no = `${String(i + 1).padStart(pad, "0")}/${String(total).padStart(pad, "0")}`;
    if (!owned.has(b.id)) {
      return (
        <li
          key={b.id}
          className="pocket pocket-empty"
          aria-label={`Card ${no}, ${RARITY_STYLES[b.rarity].label}, not collected`}
        >
          <div>
            <b>{String(i + 1).padStart(pad, "0")}</b>
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`${RARITY_STYLES[b.rarity].gem} !h-2 !w-2`}
                aria-hidden
              />
              {RARITY_STYLES[b.rarity].label}
            </span>
          </div>
        </li>
      );
    }
    return (
      <li key={b.id} className="pocket border-transparent bg-transparent">
        <Card
          card={bookRowToCardData(b)}
          detailHref={`/book/${b.id}`}
          serial={no}
          coverLoading={i < 9 ? "eager" : "lazy"}
          className="w-full"
        />
      </li>
    );
  };

  return (
    <section aria-labelledby="binder-set-heading">
      {/* Set bar: every set you've pulled from, with completion. */}
      <ul className="view-tabs -mx-4 mb-5 flex gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {sets.map((s) => {
          const on = s.id === active.id;
          return (
            <li key={s.id} className="shrink-0">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onSelectSet(s.id)}
                className={`w-44 rounded-2xl border bg-[var(--panel)] px-3.5 py-3 text-left ${
                  on
                    ? "border-[var(--accent)] shadow-[0_0_0_3px_rgba(198,255,61,0.12)]"
                    : "border-[var(--line)] hover:border-[var(--line-strong)]"
                }`}
              >
                <span className="flex items-baseline justify-between gap-2 text-sm font-semibold text-[var(--text)]">
                  <span className="truncate">{boosterTitle(s.name)}</span>
                  <span className="font-mono text-xs text-[var(--text-dim)]">
                    {s.have}/{s.books.length}
                  </span>
                </span>
                <span className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-[var(--track-bg)]">
                  <span
                    className="block h-full rounded-full bg-[image:var(--holo)]"
                    style={{
                      width: `${(s.have / Math.max(1, s.books.length)) * 100}%`,
                    }}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="binder-set-heading"
            className="display text-2xl font-bold text-[var(--text)] sm:text-3xl"
          >
            {active.name}
          </h2>
          <p className="mt-1 font-mono text-xs text-[var(--text-dim)]">
            {active.have} of {total} collected
            {active.have === total && total > 0 ? " · set complete ✦" : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setContentsOpen(true)}
          className="btn-secondary rounded-2xl px-4 text-sm"
        >
          <Info aria-hidden className="h-4 w-4" />
          Set list
        </button>
      </div>

      <div className="binder">
        <ol className="binder-page" aria-label={`${active.name}, page 1`}>
          {active.books.slice(0, half).map((b, i) => pocket(b, i))}
        </ol>
        <div className="binder-rings" aria-hidden>
          <i />
          <i />
          <i />
        </div>
        <ol
          className="binder-page"
          aria-label={`${active.name}, page 2`}
          start={half + 1}
        >
          {active.books.slice(half).map((b, i) => pocket(b, i + half))}
        </ol>
      </div>

      <PackContentsSheet
        open={contentsOpen}
        onClose={() => setContentsOpen(false)}
        packName={active.name}
        books={active.books}
        ownedIds={owned}
      />
    </section>
  );
}

// Exported for tests — the parser is the whole URL→state contract and
// deserves targeted coverage independent of the rest of the route.
export { parseCollectionSearch };
export type { CollectionSearch };

// ─────────────────────────────────────────────────────────────────────────────
// Grouped view + collapsible group
// ─────────────────────────────────────────────────────────────────────────────

function GroupedView({
  groups,
  view,
  cardById,
  packManifests,
  ownedBookIds,
}: {
  groups: ReadonlyArray<{
    key: string;
    label: string;
    cards: ReadonlyArray<CardData>;
  }>;
  view: GroupBy;
  cardById: ReadonlyMap<string, CardData>;
  packManifests: Record<string, PackManifestEntry>;
  ownedBookIds: ReadonlyArray<string>;
}) {
  // Auto-collapse when there are many groups. Tracked per view+group-key
  // so switching views resets cleanly (each view has its own identity
  // map of expanded groups).
  const initiallyCollapsed = groups.length > AUTO_COLLAPSE_THRESHOLD;
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Set of book IDs the user owns, built once and reused across the
  // pack group cards so each sheet can mark its own rows in O(1).
  // Declared here (not inside CollapsibleGroup) so it isn't rebuilt
  // per-group on every render — the set is identical across all
  // groups.
  const ownedIdSet = useMemo(() => new Set(ownedBookIds), [ownedBookIds]);

  // The map above is keyed by `${view}:${groupKey}` so it stays
  // meaningful after the user toggles views. Resetting on view change
  // would also be reasonable, but keeping prior expansions has been the
  // less-surprising behaviour when the user bounces between views.
  const isExpanded = (key: string) => {
    const explicit = expanded[`${view}:${key}`];
    return explicit ?? !initiallyCollapsed;
  };
  const toggle = (key: string) =>
    setExpanded((prev) => ({
      ...prev,
      [`${view}:${key}`]: !isExpanded(key),
    }));

  return (
    <div className="space-y-4 sm:space-y-6">
      {groups.map((g) => {
        // For pack groups, pull the manifest so the Info chip can
        // open the full-contents sheet. Group keys come out of
        // `groupCards` prefixed (`pack:${packId}`) — strip the prefix
        // to look up the raw ID. Non-pack views pass undefined and
        // the group card hides its Info affordance.
        const packId =
          view === "pack" && g.key.startsWith("pack:")
            ? g.key.slice("pack:".length)
            : null;
        const manifest = packId ? packManifests[packId] : undefined;
        return (
          <CollapsibleGroup
            key={g.key}
            group={g}
            view={view}
            expanded={isExpanded(g.key)}
            onToggle={() => toggle(g.key)}
            cardById={cardById}
            packManifest={manifest}
            ownedIdSet={ownedIdSet}
          />
        );
      })}
    </div>
  );
}

function CollapsibleGroup({
  group,
  view,
  expanded,
  onToggle,
  cardById,
  packManifest,
  ownedIdSet,
}: {
  group: { key: string; label: string; cards: ReadonlyArray<CardData> };
  view: GroupBy;
  expanded: boolean;
  onToggle: () => void;
  cardById: ReadonlyMap<string, CardData>;
  packManifest: PackManifestEntry | undefined;
  ownedIdSet: ReadonlySet<string>;
}) {
  // Preview strip — a handful of cover thumbnails shown in the collapsed
  // header so the user has visual recognition without expanding. Capped
  // at 5 so it fits on the narrowest viewport we support.
  const preview = group.cards.slice(0, 5);

  // Per-pack rarity breakdown — only shown inside the pack view. We use
  // `count` mode (not `progress`) because the page only has full
  // manifests for the editorial pack; showing raw owned counts works
  // uniformly across every pack without needing to fetch N pack
  // manifests. Computed from the group's resolved cards so it always
  // matches whatever is currently in view (search / sort aware).
  const showRarityRow = view === "pack";
  const rarityCountsForGroup = useMemo(() => {
    const resolved = group.cards
      .map((c) => cardById.get(c.id))
      .filter((c): c is CardData => !!c);
    return rarityCounts(resolved);
  }, [group.cards, cardById]);

  // "Contents" bottom sheet. Only available in pack view and only
  // when we successfully loaded the pack's manifest — otherwise the
  // sheet has nothing useful to show beyond what's already on screen.
  const [contentsOpen, setContentsOpen] = useState(false);
  const showContentsChip = view === "pack" && !!packManifest;

  return (
    <section className="panel rounded-3xl">
      {/* Header row — split into the toggle button (flex-1, covers
          most of the row) and the contents Info chip (sibling, not
          nested, so we don't break HTML by putting a button inside
          a button). The chip only shows in pack view and hides when
          we couldn't load a manifest for this pack. */}
      <div className="flex items-center gap-2 pr-2 sm:pr-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="group flex min-h-[52px] min-w-0 flex-1 items-center gap-3 rounded-3xl px-4 py-3 text-left sm:px-5"
        >
          <ChevronDown
            aria-hidden
            className={`h-4 w-4 shrink-0 text-[var(--text-dim)] transition-transform ${
              expanded ? "rotate-0" : "-rotate-90"
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <h2 className="display truncate text-base font-bold text-[var(--text)] sm:text-lg">
                {group.label}
              </h2>
              <span className="shrink-0 font-mono text-xs text-[var(--text-dim)]">
                {group.cards.length}
              </span>
            </div>
          </div>
          {!expanded && preview.length > 0 && (
            <div aria-hidden className="hidden shrink-0 items-center sm:flex">
              {preview.map((c, i) => (
                <CoverImage
                  key={c.id}
                  src={c.coverUrl}
                  alt=""
                  loading="lazy"
                  className="h-10 w-7 rounded-sm border border-[var(--line)] object-cover shadow-sm"
                  style={{
                    marginLeft: i === 0 ? 0 : "-0.5rem",
                    zIndex: preview.length - i,
                  }}
                  // Keep the slot occupied if a preview cover fails so
                  // the stacked-card visual doesn't collapse with a
                  // gap. Same dimensions, neutral fill.
                  fallback={
                    <div
                      className="h-10 w-7 rounded-sm border border-[var(--line)] bg-[var(--surface-muted)] shadow-sm"
                      style={{
                        marginLeft: i === 0 ? 0 : "-0.5rem",
                        zIndex: preview.length - i,
                      }}
                    />
                  }
                />
              ))}
            </div>
          )}
        </button>

        {showContentsChip && (
          <button
            type="button"
            onClick={() => setContentsOpen(true)}
            aria-label={`See what's in ${packManifest!.name}`}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--panel)] px-2.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)] hover:text-[var(--text)] sm:px-3"
          >
            <Info aria-hidden className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Contents</span>
          </button>
        )}
      </div>

      {expanded && (
        <div className="border-t border-[var(--line)] px-3 pb-4 pt-4 sm:px-4">
          {showRarityRow && (
            <div className="mb-4">
              <RarityGemRow
                mode="count"
                counts={rarityCountsForGroup}
                scopeLabel="in this pack"
              />
            </div>
          )}
          <CardGrid cards={group.cards} cardById={cardById} />
        </div>
      )}

      {showContentsChip && packManifest && (
        <PackContentsSheet
          open={contentsOpen}
          onClose={() => setContentsOpen(false)}
          packName={packManifest.name}
          books={packManifest.books}
          ownedIds={ownedIdSet}
        />
      )}
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Grid + progress + empty state
// ─────────────────────────────────────────────────────────────────────────────

function CardGrid({
  cards,
  cardById,
}: {
  cards: ReadonlyArray<{ id: string }>;
  cardById: ReadonlyMap<string, CardData>;
}) {
  // Gate the grid behind a skeleton until the above-the-fold covers
  // have loaded. The largest grid (desktop lg) shows 5 columns × ~2
  // rows initially, so preloading 10 covers the visible area on every
  // breakpoint without over-fetching. Images past the tenth stay lazy
  // so long collections don't hammer the network up-front.
  const ABOVE_THE_FOLD = 10;
  const preloadUrls = useMemo(() => {
    const urls: Array<string> = [];
    for (const c of cards) {
      if (urls.length >= ABOVE_THE_FOLD) break;
      const card = cardById.get(c.id);
      if (card?.coverUrl) urls.push(card.coverUrl);
    }
    return urls;
  }, [cards, cardById]);
  // 15s ceiling. A slow CDN or a cold-cache cover can easily spend
  // several seconds resolving, and bailing at 5s left real (not
  // broken) images mid-decode — the grid revealed with frozen half-
  // painted tiles that never finished. 15s is long enough that
  // every real load completes; anything still outstanding at that
  // point is genuinely broken and the `<img>` fallback takes over
  // (Card already renders a neutral tile when coverUrl is null or
  // the request errors).
  const ready = useImagesReady(preloadUrls, 15000);
  return (
    <div className="grid grid-cols-2 justify-items-center gap-4 sm:grid-cols-3 sm:gap-6 md:grid-cols-4 lg:grid-cols-5">
      {cards.map((c, i) => {
        const card = cardById.get(c.id);
        if (!card) return null;
        // While gating, render a skeleton for every cell so the
        // layout doesn't reflow on reveal. Swap to the real card
        // in one commit once images are ready (or the timeout
        // fires). Beyond the above-the-fold window, images lazy-
        // load as the user scrolls; no skeleton needed there.
        if (!ready) {
          return <CardSkeleton key={c.id} />;
        }
        return (
          <div key={c.id} className="flex w-full flex-col items-center gap-2">
            <Card
              card={card}
              className="w-full max-w-[260px]"
              detailHref={`/book/${c.id}`}
              // Pass lazy to off-fold cards so we only eagerly load
              // the first ten. `i` maps to grid position because the
              // parent sorted the list.
              coverLoading={i < ABOVE_THE_FOLD ? "eager" : "lazy"}
            />
          </div>
        );
      })}
    </div>
  );
}

/**
 * Placeholder tile that mirrors a `<Card>`'s outer dimensions and
 * 2:3 aspect ratio so the grid doesn't reflow when real cards
 * mount in. Uses the page's existing skeleton background token so
 * it reads as "loading" rather than "empty content". A soft
 * animated shimmer comes from the `.skeleton` utility in
 * styles.css — keeps the loading cue consistent across surfaces.
 */
function CardSkeleton() {
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <div
        aria-hidden
        className="skeleton aspect-[63/88] w-full max-w-[260px] rounded-[1.1rem]"
      />
    </div>
  );
}

/**
 * Resolve to `true` once every URL in `urls` has either loaded or
 * errored, or after `timeoutMs` — whichever comes first. An empty
 * input set resolves immediately so an empty-grid render path
 * (filtered-to-nothing search) doesn't get stuck on a skeleton.
 *
 * Implementation uses raw `Image` objects rather than `<img>` tags
 * with `onLoad` handlers because we want to start the network
 * fetch *before* the grid actually renders — the skeleton's whole
 * job is to occupy the layout while the browser is hitting the
 * wire. Relying on render-time <img> elements would defer the
 * fetch until we've decided to show them, undoing the point.
 *
 * Each Image listener is cleaned up on unmount so an effect-
 * restart (cards prop changes mid-flight) doesn't leak or
 * race with stale resolutions from the prior URL set.
 */
function useImagesReady(
  urls: ReadonlyArray<string>,
  timeoutMs: number,
): boolean {
  const [ready, setReady] = useState(urls.length === 0);
  // Stabilise the dependency — a new array identity each render
  // would restart the effect every time even when the URLs are
  // unchanged. Joining gives a cheap structural key; the set is
  // small (≤10) so the string concat cost is negligible.
  const key = urls.join("|");
  useEffect(() => {
    if (urls.length === 0) {
      setReady(true);
      return;
    }
    setReady(false);
    let remaining = urls.length;
    let cancelled = false;
    const imgs: Array<HTMLImageElement> = [];
    const done = () => {
      if (cancelled) return;
      remaining -= 1;
      if (remaining <= 0) setReady(true);
    };
    for (const u of urls) {
      const img = new Image();
      // Both paths count toward "resolved" — an error shouldn't
      // leave us counting down forever. The user still gets the
      // neutral tile fallback on the real render.
      img.onload = done;
      img.onerror = done;
      img.src = u;
      imgs.push(img);
    }
    const t = window.setTimeout(() => {
      if (!cancelled) setReady(true);
    }, timeoutMs);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      // Detach handlers; browsers will keep the in-flight fetch
      // warm in cache so subsequent <img> uses are instant, but
      // we don't want stale `done` calls flipping state on a
      // swapped-out URL set.
      for (const img of imgs) {
        img.onload = null;
        img.onerror = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: stabilised via `key`
  }, [key, timeoutMs]);
  return ready;
}

function EmptyState() {
  return (
    // Renders inside the /library parent's <main>.
    <section className="py-12 sm:py-20">
      <div className="mx-auto max-w-md text-center">
        <div
          className="binder mx-auto mb-8 max-w-[260px] !grid-cols-1 !p-3"
          aria-hidden
        >
          <div className="binder-page">
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i} className="pocket pocket-empty" />
            ))}
          </div>
        </div>
        <p className="eyebrow">Empty binder</p>
        <h1 className="display mt-3 text-3xl font-bold text-[var(--text)]">
          Every pocket&rsquo;s waiting
        </h1>
        <p className="mt-4 text-sm text-[var(--text-dim)]">
          Rip your first booster to start filling it. Commons fill the pages;
          Mythics are the top 1% of the whole catalog.
        </p>
        <Link
          to="/rip"
          className="btn-primary mt-8 inline-flex rounded-2xl px-8 text-sm"
        >
          Open a booster
        </Link>
      </div>
    </section>
  );
}
