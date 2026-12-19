import { Link, createFileRoute } from "@tanstack/react-router";
import { BookOpen, Layers, LayoutGrid, Sparkles } from "lucide-react";
import type { CardData, Rarity } from "@/lib/cards/types";
import type { PackSummary } from "@/server/collection";
import type { ReadingEntry } from "@/server/reading";
import { Booster, boosterTitle } from "@/components/Booster";
import { Card } from "@/components/cards/Card";
import { CoverImage } from "@/components/CoverImage";
import { bookRowToCardData } from "@/lib/cards/book-to-card";
import { RARITIES_DESC, RARITY_STYLES } from "@/lib/cards/style";
import {
  getCollectionFn,
  getPackBooksByIdsFn,
  getRipPacksFn,
} from "@/server/collection";
import { getPublicEconomyFn } from "@/server/economy";
import { listReadingEntriesFn } from "@/server/reading";

/**
 * Home route — the signed-out landing and the signed-in home share one
 * route. `getCollectionFn` returns null for anonymous callers (no redirect),
 * and `listReadingEntriesFn` throws for them, so it's swallowed to null.
 *
 * The landing's hero fan uses real catalog cards: one batched manifest
 * fetch for the starter packs, from which we pick the rarest few. Same call
 * powers nothing else, so it only runs for anonymous visitors.
 */
export const Route = createFileRoute("/")({
  loader: async () => {
    const [packs, collection, readingEntries, economy] = await Promise.all([
      getRipPacksFn(),
      getCollectionFn(),
      listReadingEntriesFn().catch(() => null),
      getPublicEconomyFn(),
    ]);
    const starters = starterPacks(packs);
    let heroCards: Array<CardData> = [];
    if (!collection && starters.length > 0) {
      const manifests = await getPackBooksByIdsFn({
        data: { packIds: starters.map((p) => p.id) },
      }).catch(() => ({}));
      heroCards = pickHeroCards(
        Object.values(manifests).flatMap((m) => m.books.map(bookRowToCardData)),
      );
    }
    return { packs: starters, collection, readingEntries, economy, heroCards };
  },
  component: Home,
});

/**
 * The curated "Modern <Genre> Starter" packs, alphabetical so the strip
 * doesn't reshuffle whenever a pack is re-saved.
 */
function starterPacks(packs: ReadonlyArray<PackSummary>): Array<PackSummary> {
  return packs
    .filter((p) => p.slug.startsWith("modern-") && p.slug.endsWith("-starter"))
    .slice()
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

/** Rarest three distinct cards with cover art, for the landing fan. */
function pickHeroCards(cards: ReadonlyArray<CardData>): Array<CardData> {
  const rank = (r: Rarity) => RARITIES_DESC.indexOf(r);
  const seen = new Set<string>();
  return cards
    .filter((c) => c.coverUrl.startsWith("http") || c.coverUrl.startsWith("/"))
    .slice()
    .sort((a, b) => rank(a.rarity) - rank(b.rarity))
    .filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))
    .slice(0, 3);
}

function Home() {
  const { packs, collection, readingEntries, economy, heroCards } =
    Route.useLoaderData();

  return (
    <main className="page-wrap space-y-16 px-4 pb-12 pt-6 sm:space-y-20 sm:pt-12">
      <DailyCallout />
      {collection ? (
        <WelcomeBack
          collection={collection}
          readingEntries={readingEntries ?? []}
          packCost={economy.packCost}
        />
      ) : (
        <Landing heroCards={heroCards} heroPack={packs[0]} />
      )}

      {packs.length > 0 && (
        <BoosterStrip packs={packs} packCost={economy.packCost} />
      )}

      <HowItWorks
        packCost={economy.packCost}
        shardsPerDupe={economy.shardsPerDupe}
      />
    </main>
  );
}

/**
 * Prototype front door: the daily puzzle sits above everything, for
 * signed-in and signed-out visitors alike. No account needed to play.
 */
function DailyCallout() {
  return (
    <Link
      to="/daily"
      className="panel rise-in flex items-center gap-4 rounded-3xl p-4 no-underline hover:-translate-y-0.5 sm:p-5"
    >
      <span className="display text-holo text-3xl font-black sm:text-4xl">
        ★?.??
      </span>
      <span className="min-w-0 flex-1">
        <span className="eyebrow block">Tome Daily · new every day</span>
        <span className="mt-1 block text-sm text-[var(--text)] sm:text-base">
          Fifteen books, one hidden trio. Find the three whose ratings average
          the target in four guesses.
        </span>
      </span>
      <span className="btn-primary shrink-0 rounded-2xl px-4 text-sm">
        Play
      </span>
    </Link>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Signed-out landing
// ─────────────────────────────────────────────────────────────────────────────

function Landing({
  heroCards,
  heroPack,
}: {
  heroCards: ReadonlyArray<CardData>;
  heroPack: PackSummary | undefined;
}) {
  const [a, b, c] = heroCards;
  return (
    <section className="rise-in grid items-center gap-10 lg:grid-cols-[1fr_1.05fr]">
      <div className="order-2 lg:order-1">
        <p className="eyebrow">◆ Series 1 is live · A card game for readers</p>
        <h1 className="display mt-5 text-5xl font-black text-[var(--text)] sm:text-7xl lg:text-[5.5rem]">
          Your reading, <span className="text-holo">pulled</span> from a pack.
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-[var(--text-dim)]">
          Finish books to earn shards. Rip boosters for five cards each. Chase
          the holo foils and the Mythics, then turn your best hand into a pack
          your friends can rip.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link
            to="/sign-in"
            className="btn-primary rounded-2xl px-7 text-base"
          >
            Start collecting →
          </Link>
          <Link to="/rip" className="btn-secondary rounded-2xl px-7 text-base">
            Browse the boosters
          </Link>
        </div>
        {/* Rarity legend. Deliberately no percentages beside the tiers:
            pulls are weighted per pack, so a fixed "odds" figure would be
            a claim the game doesn't make. Mythic's line is true of the
            catalog itself. */}
        <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2 font-mono text-xs text-[var(--text-dim)]">
          {(["common", "uncommon", "rare", "foil", "legendary"] as const).map(
            (r) => (
              <li key={r} className="inline-flex items-center gap-2">
                <span className={RARITY_STYLES[r].gem} aria-hidden />
                {RARITY_STYLES[r].label}
                {r === "legendary" && (
                  <span className="text-[var(--text-faint)]">
                    · top 1% of books
                  </span>
                )}
              </li>
            ),
          )}
        </ul>
      </div>

      {/* Stage: real cards from the catalog fanned over a booster. */}
      <div
        className="relative order-1 mx-auto h-[400px] w-full max-w-[560px] sm:h-[560px] lg:order-2"
        aria-hidden
      >
        <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(closest-side,rgba(183,140,255,0.45),transparent)] blur-2xl" />
        {b && (
          <div className="absolute left-[2%] top-[12%] w-[38%] -rotate-[13deg]">
            <Card card={b} interactive={false} className="w-full" />
          </div>
        )}
        {c && (
          <div className="absolute right-[2%] top-[15%] w-[38%] rotate-[12deg]">
            <Card card={c} interactive={false} className="w-full" />
          </div>
        )}
        {a && (
          <div className="absolute left-[29%] top-[2%] z-10 w-[43%]">
            <Card card={a} interactive={false} live className="w-full" />
          </div>
        )}
        {heroPack && (
          <div className="absolute bottom-[-2%] left-[20%] z-20 w-[34%] rotate-[8deg]">
            <Booster
              name={boosterTitle(heroPack.name)}
              slug={heroPack.slug}
              genreTags={heroPack.genreTags}
              covers={heroPack.previewCovers}
              coverImageUrl={heroPack.coverImageUrl}
            />
          </div>
        )}
      </div>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Signed-in home
// ─────────────────────────────────────────────────────────────────────────────

type Collection = NonNullable<Awaited<ReturnType<typeof getCollectionFn>>>;

function WelcomeBack({
  collection,
  readingEntries,
  packCost,
}: {
  collection: Collection;
  readingEntries: ReadonlyArray<ReadingEntry>;
  packCost: number;
}) {
  const reading = readingEntries.filter((e) => e.status === "reading");
  const nextUp = readingEntries.filter((e) => e.status === "tbr").slice(0, 4);
  const ripsAvailable = Math.floor(
    collection.shardBalance / Math.max(1, packCost),
  );
  const counts = RARITIES_DESC.map(
    (r) =>
      [r, collection.ownedBooks.filter((b) => b.rarity === r).length] as const,
  );

  return (
    <section className="rise-in space-y-6">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">Your binder</p>
          <h1 className="display mt-3 text-4xl font-black text-[var(--text)] sm:text-6xl">
            {collection.ownedBooks.length} cards collected
          </h1>
          <ul
            className="mt-4 flex flex-wrap gap-2"
            aria-label="Cards by rarity"
          >
            {counts.map(([r, n]) => (
              <li
                key={r}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--panel)] px-3 py-1 font-mono text-xs text-[var(--text-dim)]"
              >
                <span className={RARITY_STYLES[r].gem} aria-hidden />
                <span className="text-[var(--text)]">{n}</span>{" "}
                {RARITY_STYLES[r].label}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            to="/rip"
            className="btn-primary whitespace-nowrap rounded-2xl px-7 text-base"
          >
            <Sparkles aria-hidden className="h-4 w-4" />
            {ripsAvailable > 0
              ? `Rip a pack · ${ripsAvailable} available`
              : "See the boosters"}
          </Link>
          <Link
            to="/library/collection"
            className="btn-secondary whitespace-nowrap rounded-2xl px-6 text-base"
          >
            <LayoutGrid aria-hidden className="h-4 w-4" />
            Open binder
          </Link>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="panel rounded-3xl p-5 sm:p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="display text-xl font-bold text-[var(--text)]">
              Recent pulls
            </h2>
            <Link
              to="/library/collection"
              className="font-mono text-xs no-underline"
            >
              Binder →
            </Link>
          </div>
          {collection.recentPulls.length === 0 ? (
            <EmptyLine to="/rip" cta="Rip your first pack →">
              Nothing pulled yet.
            </EmptyLine>
          ) : (
            <ul className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-5">
              {collection.recentPulls.map((p) => {
                const book = collection.ownedBooks.find(
                  (b) => b.id === p.bookId,
                );
                return (
                  <li key={p.bookId}>
                    <Link
                      to="/book/$id"
                      params={{ id: p.bookId }}
                      aria-label={`${p.title} — ${RARITY_STYLES[p.rarity as Rarity].label}`}
                      className="block rounded-[0.9rem] no-underline transition hover:-translate-y-1"
                    >
                      {book ? (
                        <Card
                          card={bookRowToCardData(book)}
                          interactive={false}
                          className="w-full"
                        />
                      ) : (
                        <CoverImage
                          src={p.coverUrl}
                          alt=""
                          className="aspect-[63/88] w-full rounded-xl object-cover"
                        />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="panel rounded-3xl p-5 sm:p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="display text-xl font-bold text-[var(--text)]">
              Reading
            </h2>
            <Link
              to="/library/reading"
              className="font-mono text-xs no-underline"
            >
              Log →
            </Link>
          </div>
          <ShelfRow
            label="Now reading"
            entries={reading}
            empty={
              <EmptyLine to="/library/reading" cta="Log a book →">
                Start a book to earn 5 shards.
              </EmptyLine>
            }
          />
          <ShelfRow
            label="Next up"
            entries={nextUp}
            empty={
              <EmptyLine to="/library/reading" cta="Add to TBR →">
                Shelve what you want to read next.
              </EmptyLine>
            }
          />
        </div>
      </div>
    </section>
  );
}

function ShelfRow({
  label,
  entries,
  empty,
}: {
  label: string;
  entries: ReadonlyArray<ReadingEntry>;
  empty: React.ReactNode;
}) {
  return (
    <div className="mt-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
        {label}
      </p>
      {entries.length === 0 ? (
        empty
      ) : (
        <ul className="mt-2 flex gap-3 overflow-x-auto pb-1">
          {entries.map((e) => (
            <li key={e.bookId} className="shrink-0">
              <Link
                to="/book/$id"
                params={{ id: e.bookId }}
                aria-label={e.book.title}
                title={e.book.title}
                className="block w-16 no-underline transition hover:-translate-y-0.5"
              >
                <CoverImage
                  src={e.book.coverUrl}
                  alt=""
                  loading="lazy"
                  className="aspect-[2/3] w-full rounded-lg border border-[var(--line)] object-cover"
                  fallback={
                    <div className="grid aspect-[2/3] w-full place-items-center rounded-lg border border-[var(--line)] bg-[var(--panel-2)] text-sm font-bold text-[var(--text-dim)]">
                      {e.book.title.slice(0, 1)}
                    </div>
                  }
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EmptyLine({
  to,
  cta,
  children,
}: {
  to: "/rip" | "/library/reading";
  cta: string;
  children: React.ReactNode;
}) {
  return (
    <p className="mt-3 rounded-2xl border border-dashed border-[var(--line-strong)] p-4 text-sm text-[var(--text-dim)]">
      {children}{" "}
      <Link to={to} className="font-semibold no-underline">
        {cta}
      </Link>
    </p>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Booster strip
// ─────────────────────────────────────────────────────────────────────────────

function BoosterStrip({
  packs,
  packCost,
}: {
  packs: ReadonlyArray<PackSummary>;
  packCost: number;
}) {
  return (
    <section aria-labelledby="boosters-heading">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Boosters</p>
          <h2
            id="boosters-heading"
            className="display mt-3 text-3xl font-black text-[var(--text)] sm:text-5xl"
          >
            Pick a booster.
          </h2>
        </div>
        <Link
          to="/rip"
          className="btn-secondary self-start rounded-2xl px-5 text-sm sm:self-end"
        >
          All boosters →
        </Link>
      </div>
      <ul className="-mx-4 mt-7 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-5">
        {packs.map((pack) => (
          <li key={pack.id} className="w-[46%] shrink-0 snap-start sm:w-auto">
            <Link
              to="/rip/$slug"
              params={{ slug: pack.slug }}
              aria-label={`Open ${pack.name}`}
              className="block rounded-2xl no-underline transition hover:-translate-y-1.5"
            >
              <Booster
                name={boosterTitle(pack.name)}
                slug={pack.slug}
                genreTags={pack.genreTags}
                covers={pack.previewCovers}
                coverImageUrl={pack.coverImageUrl}
                price={`${packCost} ◆`}
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// How it works
// ─────────────────────────────────────────────────────────────────────────────

function HowItWorks({
  packCost,
  shardsPerDupe,
}: {
  packCost: number;
  shardsPerDupe: number;
}) {
  const steps = [
    {
      icon: <BookOpen aria-hidden className="h-5 w-5" />,
      title: "Read",
      body: "Start a book for 5 shards, finish it for 100. Reading is the only way to earn.",
    },
    {
      icon: <Sparkles aria-hidden className="h-5 w-5" />,
      title: "Rip",
      body: `${packCost} shards a booster. Five cards, weighted toward the good stuff. Dupes refund ${shardsPerDupe}.`,
    },
    {
      icon: <LayoutGrid aria-hidden className="h-5 w-5" />,
      title: "Collect",
      body: "Slot every card into your binder. Complete a set, flex the page.",
    },
    {
      icon: <Layers aria-hidden className="h-5 w-5" />,
      title: "Deck",
      body: "Build a 10+ card deck. Publish it and it becomes a booster anyone can rip.",
    },
  ];
  return (
    <section aria-labelledby="how-heading">
      <h2 id="how-heading" className="sr-only">
        How Tome works
      </h2>
      <ol className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.title} className="panel rounded-3xl p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <span className="display text-3xl font-black text-holo sm:text-4xl">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="text-[var(--text-dim)]">{s.icon}</span>
            </div>
            <h3 className="display mt-3 text-lg font-bold text-[var(--text)] sm:text-xl">
              {s.title}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-dim)]">
              {s.body}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
