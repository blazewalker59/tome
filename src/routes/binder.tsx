import { useMemo } from "react";
import {
  Link,
  createFileRoute,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import type { CardData } from "@/lib/cards/types";
import { Card } from "@/components/cards/Card";
import { getBinderFn } from "@/server/cards";

/**
 * /binder — the long-term layer. Three shelves:
 *   Read    bound cards, grouped by the year you read them (imports and
 *           "I'd already read it" go under "Before Tome")
 *   Reading in progress
 *   Unread  proofs from packs and the daily puzzle, your to-read pile
 */

type Tab = "read" | "reading" | "unread";
const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: "read", label: "Read" },
  { id: "reading", label: "Reading" },
  { id: "unread", label: "Unread" },
];

export const Route = createFileRoute("/binder")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } =>
    s.tab === "reading" || s.tab === "unread" ? { tab: s.tab } : {},
  loader: async () => {
    try {
      return { binder: await getBinderFn() };
    } catch {
      throw redirect({ to: "/sign-in", search: { redirect: "/binder" } });
    }
  },
  component: BinderPage,
});

function groupByYear(
  cards: ReadonlyArray<CardData>,
): Array<[string, Array<CardData>]> {
  const groups = new Map<string, Array<CardData>>();
  for (const c of cards) {
    const key = c.plate?.boundAt
      ? String(new Date(c.plate.boundAt).getFullYear())
      : "Before Tome";
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups].sort((a, b) =>
    a[0] === "Before Tome"
      ? 1
      : b[0] === "Before Tome"
        ? -1
        : Number(b[0]) - Number(a[0]),
  );
}

function BinderPage() {
  const { binder } = Route.useLoaderData();
  const { tab = "read" } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const counts = {
    read: binder.bound.length,
    reading: binder.reading.length,
    unread: binder.proofs.length,
  };
  const total = counts.read + counts.reading + counts.unread;
  const readGroups = useMemo(() => groupByYear(binder.bound), [binder.bound]);

  return (
    <main className="page-wrap px-4 pb-16 pt-6 sm:pt-10">
      <p className="eyebrow">Ex Libris</p>
      <h1 className="display mt-2 text-4xl font-black text-[var(--text)]">
        Your binder
      </h1>
      <p className="mt-2 text-sm text-[var(--text-dim)]">
        {total === 0
          ? "Empty for now: import your Hardcover shelf, play the daily, or open a pack."
          : `${counts.read} read · ${counts.reading} reading · ${counts.unread} unread`}
      </p>

      <div role="tablist" className="view-tabs mt-5">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() =>
              void navigate({
                search: t.id === "read" ? {} : { tab: t.id },
                replace: true,
              })
            }
            className="view-tab"
          >
            {t.label}{" "}
            <span className="ml-1 font-mono text-[11px] opacity-70">
              {counts[t.id]}
            </span>
          </button>
        ))}
      </div>

      {total === 0 ? (
        <div className="panel mt-8 rounded-3xl p-6 text-center">
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link
              to="/welcome"
              className="btn-primary rounded-2xl px-6 text-sm no-underline"
            >
              Import from Hardcover
            </Link>
            <Link
              to="/daily"
              className="btn-secondary rounded-2xl px-6 text-sm no-underline"
            >
              Play today&rsquo;s puzzle
            </Link>
          </div>
        </div>
      ) : tab === "read" ? (
        readGroups.length === 0 ? (
          <Empty text="Nothing read yet. Start an unread card and finish it to bind it." />
        ) : (
          readGroups.map(([year, list]) => (
            <section key={year} className="mt-8">
              <h2 className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-dim)]">
                {year} · {list.length}
              </h2>
              <Grid cards={list} />
            </section>
          ))
        )
      ) : tab === "reading" ? (
        binder.reading.length === 0 ? (
          <Empty text="Not reading anything right now. Pick an unread card and start it." />
        ) : (
          <Grid cards={binder.reading} />
        )
      ) : binder.proofs.length === 0 ? (
        <Empty text="No unread cards. Packs and the daily puzzle bring new ones." />
      ) : (
        <Grid cards={binder.proofs} />
      )}
    </main>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="mt-8 rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--text-dim)]">
      {text}
    </p>
  );
}

function Grid({ cards }: { cards: ReadonlyArray<CardData> }) {
  return (
    <ul className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-5 lg:grid-cols-6">
      {cards.map((c) => (
        <li key={c.id}>
          <Link
            to="/card/$id"
            params={{ id: String(c.id) }}
            aria-label={`${c.title}, ${c.plate?.state === "bound" ? "read" : c.plate?.state === "reading" ? "reading" : "unread"}`}
            className="block no-underline transition hover:-translate-y-0.5"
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
  );
}
