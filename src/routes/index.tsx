import { Link, createFileRoute } from "@tanstack/react-router";
import { BookOpen, Download, LayoutGrid, Package, Puzzle } from "lucide-react";
import type { HomeView } from "@/server/home";
import type { CardData } from "@/lib/cards/types";
import { Card } from "@/components/cards/Card";
import { getHomeFn } from "@/server/home";

/**
 * Home. Signed out: the pitch, with today's puzzle as the front door.
 * Signed in: today (puzzle + packs), onboarding if there's no import yet,
 * what you're reading, and what you've read lately.
 */
export const Route = createFileRoute("/")({
  loader: async () => ({ home: await getHomeFn() }),
  component: Home,
});

function Home() {
  const { home } = Route.useLoaderData();
  return (
    <main className="page-wrap space-y-10 px-4 pb-12 pt-6 sm:space-y-14 sm:pt-12">
      {home.me ? <Today home={home} me={home.me} /> : <Landing home={home} />}
    </main>
  );
}

function DailyCard({
  home,
  played,
}: {
  home: HomeView;
  played?: { won: boolean } | null;
}) {
  return (
    <Link
      to="/daily"
      className="panel rise-in flex items-center gap-4 rounded-3xl p-4 no-underline hover:-translate-y-0.5 sm:p-5"
    >
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[image:var(--holo)] text-[var(--bg)]">
        <Puzzle aria-hidden className="h-7 w-7" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="eyebrow block">
          Tome Daily #{home.today.number} · {home.today.label}
        </span>
        <span className="mt-1 block text-sm text-[var(--text)] sm:text-base">
          {played
            ? played.won
              ? "Solved today. Come back at midnight ET for the next one."
              : "Played today. The shelf won this one."
            : "Fifteen books, one hidden answer. A new puzzle every day."}
        </span>
      </span>
      <span
        className={`${played ? "btn-secondary" : "btn-primary"} shrink-0 rounded-2xl px-4 text-sm`}
      >
        {played ? "Review" : "Play"}
      </span>
    </Link>
  );
}

function Landing({ home }: { home: HomeView }) {
  const [a, b, c] = home.showcase;
  return (
    <>
      <section className="rise-in grid items-center gap-8 lg:grid-cols-[1fr_1fr]">
        <div>
          <p className="eyebrow">◆ A card game for readers</p>
          <h1 className="display mt-4 text-5xl font-black text-[var(--text)] sm:text-7xl">
            Your reading, <span className="text-holo">as cards</span>.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-[var(--text-dim)]">
            Play a new book puzzle every day. Earn packs of books to discover.
            Every book you finish becomes your own numbered card.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/daily"
              className="btn-primary rounded-2xl px-7 text-base no-underline"
            >
              Play today&rsquo;s puzzle
            </Link>
            <Link
              to="/sign-in"
              className="btn-secondary rounded-2xl px-7 text-base no-underline"
            >
              Start collecting
            </Link>
          </div>
        </div>
        {a && (
          <div
            className="relative mx-auto h-[340px] w-full max-w-[460px] sm:h-[460px]"
            aria-hidden
          >
            <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(closest-side,rgba(183,140,255,0.45),transparent)] blur-2xl" />
            {b && (
              <Fan
                card={b}
                className="left-[2%] top-[12%] w-[40%] -rotate-[12deg]"
              />
            )}
            {c && (
              <Fan
                card={c}
                className="right-[2%] top-[14%] w-[40%] rotate-[11deg]"
              />
            )}
            <Fan card={a} className="left-[27%] top-[2%] z-10 w-[46%]" live />
          </div>
        )}
      </section>

      <DailyCard home={home} />

      <section className="grid gap-3 sm:grid-cols-3">
        <Step
          icon={<Puzzle className="h-5 w-5" />}
          n="01"
          title="Play the daily"
        >
          Seven game types a week: rank books by their ratings, or name the
          author from a few clues. No account needed.
        </Step>
        <Step icon={<Package className="h-5 w-5" />} n="02" title="Open packs">
          A free pack every day, one more for finishing the puzzle. Packs bring
          unread books to discover.
        </Step>
        <Step
          icon={<BookOpen className="h-5 w-5" />}
          n="03"
          title="Read & bind"
        >
          Finish a book and its card binds: full colour, your reader number, a
          finish from your rating.
        </Step>
      </section>
    </>
  );
}

function Fan({
  card,
  className,
  live = false,
}: {
  card: CardData;
  className: string;
  live?: boolean;
}) {
  return (
    <div className={`absolute ${className}`}>
      <Card card={card} interactive={false} live={live} className="w-full" />
    </div>
  );
}

function Step({
  icon,
  n,
  title,
  children,
}: {
  icon: React.ReactNode;
  n: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="panel rounded-3xl p-5">
      <div className="flex items-center justify-between text-[var(--accent)]">
        <span className="display text-holo text-3xl font-black">{n}</span>
        {icon}
      </div>
      <h3 className="display mt-3 text-lg font-bold text-[var(--text)]">
        {title}
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-[var(--text-dim)]">
        {children}
      </p>
    </div>
  );
}

function Today({
  home,
  me,
}: {
  home: HomeView;
  me: NonNullable<HomeView["me"]>;
}) {
  return (
    <>
      <section className="rise-in">
        <p className="eyebrow">Today</p>
        <h1 className="display mt-2 text-4xl font-black text-[var(--text)] sm:text-5xl">
          {me.unopened > 0 ? (
            <>
              {me.unopened} pack{me.unopened === 1 ? "" : "s"}{" "}
              <span className="text-holo">waiting</span>
            </>
          ) : (
            "All caught up"
          )}
        </h1>
        <div className="mt-5 grid gap-3">
          <DailyCard home={home} played={me.played} />
          {me.unopened > 0 && (
            <Link
              to="/packs"
              className="btn-primary rounded-2xl text-base no-underline"
            >
              <Package aria-hidden className="h-4 w-4" /> Open{" "}
              {me.unopened === 1 ? "your pack" : "your packs"}
            </Link>
          )}
        </div>
      </section>

      {!me.imported && (
        <Link
          to="/welcome"
          className="panel flex items-center gap-4 rounded-3xl border-[var(--accent)] p-5 no-underline"
        >
          <Download
            aria-hidden
            className="h-6 w-6 shrink-0 text-[var(--accent)]"
          />
          <span className="flex-1">
            <span className="block font-semibold text-[var(--text)]">
              Bring your shelf from Hardcover
            </span>
            <span className="block text-sm text-[var(--text-dim)]">
              Every book you&rsquo;ve read becomes your card, plus a First
              Edition pack.
            </span>
          </span>
        </Link>
      )}

      <Shelf
        title="Reading now"
        cards={me.reading}
        empty="Start an unread card from your binder."
        tab="reading"
      />
      <Shelf
        title="Recently read"
        cards={me.recent}
        empty="Finish a book to bind your first card."
      />

      <Link
        to="/binder"
        className="panel flex items-center gap-4 rounded-3xl p-5 no-underline"
      >
        <LayoutGrid aria-hidden className="h-6 w-6 text-[var(--accent)]" />
        <span className="flex-1 font-mono text-sm text-[var(--text)]">
          {me.counts.bound} read · {me.counts.reading} reading ·{" "}
          {me.counts.proof} unread
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
          Binder →
        </span>
      </Link>
    </>
  );
}

function Shelf({
  title,
  cards,
  empty,
  tab,
}: {
  title: string;
  cards: Array<CardData>;
  empty: string;
  tab?: "reading";
}) {
  return (
    <section>
      <div className="flex items-baseline justify-between">
        <h2 className="display text-xl font-bold text-[var(--text)]">
          {title}
        </h2>
        <Link
          to="/binder"
          search={tab ? { tab } : {}}
          className="font-mono text-xs no-underline"
        >
          Binder →
        </Link>
      </div>
      {cards.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-[var(--line)] p-4 text-sm text-[var(--text-dim)]">
          {empty}
        </p>
      ) : (
        <ul className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {cards.map((c) => (
            <li key={c.id}>
              <Link
                to="/card/$id"
                params={{ id: String(c.id) }}
                className="block no-underline"
              >
                <Card
                  card={c}
                  interactive={false}
                  coverLoading="lazy"
                  className="w-full"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
