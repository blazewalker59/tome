import {
  Link,
  createFileRoute,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import { Download } from "lucide-react";
import type { CardData } from "@/lib/cards/types";
import { Card } from "@/components/cards/Card";
import { getBinderFn } from "@/server/cards";

/**
 * /binder — the collection. Three shelves as three equal tiles (they're the
 * tabs): Read, Reading, Unread. One dense grid underneath, newest first,
 * each card captioned with the one fact that matters on that shelf.
 */

type Tab = "read" | "reading" | "unread";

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

function monthYear(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

function caption(card: CardData, tab: Tab): string {
  const p = card.plate;
  if (!p) return "";
  if (tab === "read") {
    const when = p.boundAt ? monthYear(p.boundAt) : "Before Tome";
    return p.readerNumber ? `#${p.readerNumber} · ${when}` : when;
  }
  if (tab === "reading") return "Reading";
  return p.source === "Pack"
    ? "From a pack"
    : p.source.startsWith("Daily")
      ? "From the daily"
      : "Want to read";
}

function BinderPage() {
  const { binder } = Route.useLoaderData();
  const { tab = "read" } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const shelves: Array<{ id: Tab; label: string; cards: Array<CardData> }> = [
    { id: "read", label: "Read", cards: binder.bound },
    { id: "reading", label: "Reading", cards: binder.reading },
    { id: "unread", label: "Unread", cards: binder.proofs },
  ];
  const total =
    binder.bound.length + binder.reading.length + binder.proofs.length;
  const current = shelves.find((s) => s.id === tab)!;

  return (
    <main className="page-wrap px-4 pb-10 pt-5 sm:pt-10">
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
              onClick={() =>
                void navigate({
                  search: s.id === "read" ? {} : { tab: s.id },
                  replace: true,
                })
              }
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
      ) : current.cards.length === 0 ? (
        <Empty>
          {tab === "read"
            ? "Nothing read yet. Start an unread card, finish it, and it binds here."
            : tab === "reading"
              ? "Not reading anything. Open an unread card and start it."
              : "No unread cards. Packs and the daily bring new ones."}
        </Empty>
      ) : (
        <ul className="mx-auto mt-5 grid max-w-3xl grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-5">
          {current.cards.map((c) => (
            <li key={c.id}>
              <Link
                to="/card/$id"
                params={{ id: String(c.id) }}
                aria-label={c.title}
                className="block no-underline transition active:scale-[0.98]"
              >
                <Card
                  card={c}
                  interactive={false}
                  coverLoading="lazy"
                  className="w-full"
                />
                <span className="mt-1.5 block truncate text-center font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-faint)]">
                  {caption(c, tab)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto mt-6 max-w-md rounded-3xl border border-dashed border-[var(--line)] p-6 text-center text-sm leading-relaxed text-[var(--text-dim)]">
      {children}
    </div>
  );
}
