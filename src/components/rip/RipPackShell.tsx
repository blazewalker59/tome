import { useMemo, useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { BookOpen, ChevronLeft, Info } from "lucide-react";
import type { CardData } from "@/lib/cards/types";
import type { PoolEntry, RipOutcome } from "@/lib/cards/pull";
import type { CollectionPayload, PackPayload } from "@/server/collection";
import { PackRip } from "@/components/cards/PackRip";
import { PackContentsSheet } from "@/components/PackContentsSheet";
import { bookRowToCardData } from "@/lib/cards/book-to-card";
import { applyRip, pullPack } from "@/lib/cards/pull";
import { duplicateFlags } from "@/lib/cards/reveal";
import { INSUFFICIENT_SHARDS_PREFIX, recordRipFn } from "@/server/collection";

/**
 * Shared rip-flow UI. Rendered by both `/rip/$slug` (editorial) and
 * `/rip/u/$username/$slug` (user-authored). Loader shape is the same
 * on both routes — `PackPayload` + `CollectionPayload` + economy — so
 * the only thing that varies is the "back" target, which the picker
 * routes own.
 *
 * Kept as a single component (not split per-section) because the
 * state machine — roll, reveal, commit, optionally reveal again —
 * is tightly interleaved and not useful to individual sections in
 * isolation.
 */
export interface EconomyView {
  packCost: number;
  shardsPerDupe: number;
}

export interface RipPackShellProps {
  pack: PackPayload;
  collection: CollectionPayload;
  economy: EconomyView;
  /** Where the "back" chip should link. Defaults to `/rip` (the
   *  editorial picker). User-pack flow passes the creator profile so
   *  the back arrow returns to the pack's public page. */
  backTo?: string;
  /** Label for the back chip, shown on ≥sm screens. */
  backLabel?: string;
}

interface RipState {
  pulledCards: Array<CardData>;
  outcome: RipOutcome;
}

/** Roll a fresh 5-card pull using the pack's rarity-weighted pool. */
function rollRip(
  pool: ReadonlyArray<PoolEntry>,
  cardById: ReadonlyMap<string, CardData>,
  ownedBookIds: ReadonlySet<string>,
  shardsPerDupe: number,
): RipState {
  const pulls = pullPack({ pool });
  const outcome = applyRip({ pulls, ownedBookIds, shardsPerDupe });
  const pulledCards = pulls.map((p) => {
    const card = cardById.get(p.bookId);
    if (!card) throw new Error(`rollRip: missing card data for ${p.bookId}`);
    return card;
  });
  return { pulledCards, outcome };
}

export function RipPackShell({
  pack,
  collection,
  economy,
  backTo = "/rip",
  backLabel = "All packs",
}: RipPackShellProps) {
  const router = useRouter();

  // Memoise pool + lookup map derived from server data so re-rolls don't
  // re-compute them on every "Rip another" click.
  const { pool, cardById } = useMemo(() => {
    const cards = pack.books.map(bookRowToCardData);
    return {
      pool: cards.map<PoolEntry>((c) => ({ bookId: c.id, rarity: c.rarity })),
      cardById: new Map(cards.map((c) => [c.id, c])),
    };
  }, [pack.books]);

  const ownedBookIds = useMemo(
    () => new Set(collection.ownedBookIds),
    [collection.ownedBookIds],
  );

  // Gate the rip flow entirely when the user can't afford a pack.
  // Rolling cards only to have the server reject the commit would
  // waste the emotional beat of the reveal; blocking at page load
  // means the "need more shards" state reads as the primary thing
  // on the screen, with a clear way to earn more.
  const canAfford = collection.shardBalance >= economy.packCost;

  const [ripState, setRipState] = useState<RipState>(() =>
    // We still roll an initial rip even when the user can't afford it
    // because the component unconditionally references `ripState`
    // below; the `canAfford` branch short-circuits before anything
    // about this rolled state is rendered.
    rollRip(pool, cardById, ownedBookIds, economy.shardsPerDupe),
  );
  const [ripKey, setRipKey] = useState(0);
  const [committedKey, setCommittedKey] = useState<number | null>(null);
  const [savingError, setSavingError] = useState<string | null>(null);
  const [contentsOpen, setContentsOpen] = useState(false);

  async function handleRipComplete() {
    // Guard against StrictMode double-invokes and animation re-triggers.
    if (committedKey === ripKey) return;
    setCommittedKey(ripKey);
    setSavingError(null);
    try {
      await recordRipFn({
        data: {
          packId: pack.packId,
          pulledBookIds: ripState.outcome.pulls.map((p) => p.bookId),
        },
      });

      // No toast here: the summary line under "Pack opened" already shows
      // new/dupes/refund/net, and a toast at the top of the stage covered
      // it. Failures still surface through `savingError` below.
      // Refresh the loader so the next render sees the new collection.
      await router.invalidate();
    } catch (err) {
      // Surface failures but don't block the animation — the user has
      // already seen the cards. Retry is implicit on "Rip another".
      console.error("[rip] recordRip failed:", err);
      const message = err instanceof Error ? err.message : String(err);
      if (message.startsWith(INSUFFICIENT_SHARDS_PREFIX)) {
        setSavingError(
          "Not enough shards to commit this rip. Finish a book or start one to earn more.",
        );
      } else {
        setSavingError("We couldn't save that rip. Try again.");
      }
    }
  }

  function handleRipAnother() {
    setRipState(rollRip(pool, cardById, ownedBookIds, economy.shardsPerDupe));
    setRipKey((k) => k + 1);
  }

  const { outcome } = ripState;
  const dupeFlags = useMemo(
    () =>
      duplicateFlags(
        ripState.outcome.pulls.map((p) => p.bookId),
        ownedBookIds,
      ),
    [ripState, ownedBookIds],
  );
  // Booster art comes from the pack's pool — never from the pull, so the
  // wrapper can't spoil what's inside.
  const packCovers = useMemo(
    () =>
      pack.books
        .map((b) => b.coverUrl)
        .filter((c): c is string => Boolean(c))
        .slice(0, 3),
    [pack.books],
  );

  return (
    <main className="viewport-stage">
      <header className="relative px-4 pb-2 pt-3 text-center sm:pb-3 sm:pt-5">
        {/* Back link. Absolutely positioned so the pack name stays centered;
            a plain href so this shell serves both editorial and user packs. */}
        <a
          href={backTo}
          aria-label={`Back to ${backLabel.toLowerCase()}`}
          className="absolute left-3 top-1/2 inline-flex min-h-9 -translate-y-1/2 items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--panel)] px-2.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)] no-underline hover:text-[var(--text)] sm:left-4 sm:px-3"
        >
          <ChevronLeft aria-hidden className="h-4 w-4" />
          <span className="hidden sm:inline">{backLabel}</span>
        </a>

        {/* Contents chip — opens a sheet listing every book in the pack by
            rarity, so the user can see what they're rolling into. */}
        <button
          type="button"
          onClick={() => setContentsOpen(true)}
          aria-label="See what's in this pack"
          className="absolute right-3 top-1/2 inline-flex min-h-9 -translate-y-1/2 items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--panel)] px-2.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)] hover:text-[var(--text)] sm:right-4 sm:px-3"
        >
          <Info aria-hidden className="h-4 w-4" />
          <span className="hidden sm:inline">Contents</span>
        </button>

        <p className="eyebrow">{pack.name}</p>
        {/* Price vs. balance — the two numbers behind the decision to rip.
            Balance turns red when the pack isn't affordable. */}
        <div className="mt-1.5 flex items-center justify-center gap-2 font-mono text-xs text-[var(--text-dim)]">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1">
            Cost <span className="text-[var(--text)]">{economy.packCost}</span>
            <span className="gem gem-foil" aria-hidden />
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
              canAfford
                ? "border-[var(--line)] bg-[var(--panel)]"
                : "border-[color:var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]"
            }`}
          >
            Balance{" "}
            <span className={canAfford ? "text-[var(--text)]" : undefined}>
              {collection.shardBalance}
            </span>
            <span className="gem gem-foil" aria-hidden />
            <span className="sr-only">shards</span>
          </span>
        </div>
      </header>

      {canAfford ? (
        <PackRip
          key={ripKey}
          cards={ripState.pulledCards}
          packName={pack.name}
          packSlug={pack.slug}
          packGenreTags={pack.genreTags}
          packCoverImageUrl={pack.coverImageUrl}
          packCovers={packCovers}
          duplicates={dupeFlags}
          shardsPerDupe={economy.shardsPerDupe}
          onComplete={handleRipComplete}
          onRipAnother={handleRipAnother}
          summary={
            <RipSummary
              shardsEarned={outcome.shardsEarned}
              packCost={economy.packCost}
              newCount={outcome.newCards.length}
              duplicateCount={outcome.duplicates.length}
              error={savingError}
            />
          }
        />
      ) : (
        <InsufficientShardsState
          shardBalance={collection.shardBalance}
          packCost={economy.packCost}
        />
      )}

      <PackContentsSheet
        open={contentsOpen}
        onClose={() => setContentsOpen(false)}
        packName={pack.name}
        books={pack.books}
        subheadSuffix="Each rip draws 5"
      />
    </main>
  );
}

/**
 * Shown in place of the rip flow when the user doesn't have enough
 * shards to commit. Frames the shortage as a next-action ("keep
 * reading to earn more") rather than a dead-end. The two CTAs map
 * to the two ways a user can actually earn shards right now: mark
 * a book as reading/read, or browse the library to find something
 * to start.
 */
function InsufficientShardsState({
  shardBalance,
  packCost,
}: {
  shardBalance: number;
  packCost: number;
}) {
  const shortfall = Math.max(0, packCost - shardBalance);
  const pct = Math.min(
    100,
    Math.round((shardBalance / Math.max(1, packCost)) * 100),
  );
  return (
    <section className="overflow-y-auto px-4 pb-16 pt-8 sm:pt-12">
      <div className="mx-auto max-w-md">
        <div className="panel rounded-3xl p-6 text-center sm:p-8">
          <p className="eyebrow">Not enough shards</p>
          <h2 className="display mt-3 text-2xl font-bold text-[var(--text)] sm:text-3xl">
            {shortfall} more to rip this pack
          </h2>
          <p className="mt-3 text-sm text-[var(--text-dim)]">
            Shards come from reading. Starting a book earns a little; finishing
            one pays out a full pack&rsquo;s worth.
          </p>

          <div className="mt-6 text-left">
            <div className="flex justify-between font-mono text-xs text-[var(--text-dim)]">
              <span>
                You have{" "}
                <span className="text-[var(--text)]">{shardBalance}</span>
              </span>
              <span>
                Pack <span className="text-[var(--text)]">{packCost}</span>
              </span>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--track-bg)]"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={packCost}
              aria-valuenow={shardBalance}
              aria-label="Shards toward this pack"
            >
              <div
                className="h-full rounded-full bg-[image:var(--holo)]"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <div className="mt-7 flex flex-col items-center gap-2 sm:flex-row sm:justify-center">
            <Link
              to="/library/reading"
              className="btn-primary w-full rounded-2xl px-6 text-sm sm:w-auto"
            >
              <BookOpen aria-hidden className="h-4 w-4" />
              Log a book
            </Link>
            <Link
              to="/rip"
              className="btn-secondary w-full rounded-2xl px-6 text-sm sm:w-auto"
            >
              Back to packs
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function RipSummary({
  shardsEarned,
  packCost,
  newCount,
  duplicateCount,
  error,
}: {
  shardsEarned: number;
  packCost: number;
  newCount: number;
  duplicateCount: number;
  error: string | null;
}) {
  if (error) {
    return (
      <p
        role="alert"
        className="mx-auto inline-flex max-w-md items-center rounded-xl border border-[color:var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]"
      >
        Save failed — {error}
      </p>
    );
  }
  if (newCount === 0 && duplicateCount === 0) return null;
  const net = shardsEarned - packCost;
  return (
    <p className="font-mono text-xs text-[var(--text-dim)]">
      <span className="text-[var(--text)]">{newCount} new</span> ·{" "}
      {duplicateCount} dupe{duplicateCount === 1 ? "" : "s"}
      {shardsEarned > 0 && (
        <span className="text-[var(--accent)]">
          {" "}
          · +{shardsEarned} ◆ refunded
        </span>
      )}{" "}
      · net {net >= 0 ? `+${net}` : net} ◆
    </p>
  );
}
