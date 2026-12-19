import { memo, useMemo, useState } from "react";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { Check } from "lucide-react";
import type { SetDetail } from "@/server/sets";
import { Card } from "@/components/cards/Card";
import { OddsSheet } from "@/components/packs/OddsSheet";
import { FINISHES_DESC } from "@/lib/cards/finish";
import { FINISH_STYLES } from "@/lib/cards/style";
import { MILESTONES, MILESTONE_REWARD } from "@/lib/sets/progress";
import { getSetFn } from "@/server/sets";

/**
 * /sets/$slug — one set's checklist: every book with its collector number,
 * what you own and in which finish, completion and its rewards, and the
 * odds. Missing books stay visible (dimmed) so you can see what's inside.
 */
export const Route = createFileRoute("/sets/$slug")({
  loader: async ({ params }) => {
    try {
      return { set: await getSetFn({ data: { slug: params.slug } }) };
    } catch {
      throw notFound();
    }
  },
  component: SetPage,
});

type Show = "all" | "owned" | "missing";

function SetPage() {
  const { set } = Route.useLoaderData();
  const [show, setShow] = useState<Show>("all");
  const [odds, setOdds] = useState(false);
  const books = useMemo(
    () =>
      set.books.filter((b) =>
        show === "all" ? true : show === "owned" ? b.owned : !b.owned,
      ),
    [set.books, show],
  );
  const c = set.completion;

  return (
    <main className="page-wrap mx-auto max-w-3xl px-4 pb-8 pt-5 sm:pt-10">
      <header className="text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]">
          Starter set · {set.code} · {set.total} books
        </p>
        <h1 className="display text-holo mt-1.5 text-[2rem] font-black leading-none sm:text-5xl">
          {set.name}
        </h1>
        <p className="mx-auto mt-2 max-w-[22rem] text-[15px] leading-snug text-[var(--text)]">
          {set.pitch}
        </p>
      </header>

      {c ? (
        <Progress set={set} />
      ) : (
        <p className="mx-auto mt-4 max-w-sm text-center text-[13px] text-[var(--text-dim)]">
          <Link to="/sign-in" search={{ redirect: `/sets/${set.slug}` }}>
            Sign in
          </Link>{" "}
          to collect this set: packs, kept puzzle books and your Hardcover shelf
          all count.
        </p>
      )}

      <div className="mt-5 flex items-center justify-between gap-2">
        <div className="flex gap-1.5" role="group" aria-label="Show">
          {(["all", "owned", "missing"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={show === k}
              onClick={() => setShow(k)}
              disabled={!c && k !== "all"}
              className={`chip rounded-full border px-3 text-[12px] capitalize disabled:opacity-40 ${
                show === k
                  ? "border-[var(--text)] bg-[var(--text)] text-[var(--bg)]"
                  : "border-[var(--line)] bg-[var(--panel)] text-[var(--text-dim)]"
              }`}
            >
              {k}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setOdds(true)}
          className="min-h-[36px] rounded-full px-3 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent)]"
        >
          Odds
        </button>
      </div>

      <ul className="mt-3 grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-5">
        {books.map((b) => (
          <Slot key={b.card.id} entry={b} />
        ))}
      </ul>

      <OddsSheet open={odds} onClose={() => setOdds(false)} />
    </main>
  );
}

function Progress({ set }: { set: SetDetail }) {
  const c = set.completion!;
  return (
    <section aria-label="Completion" className="panel mt-5 rounded-3xl p-4">
      <div className="flex items-baseline justify-between">
        <p className="display text-2xl font-black text-[var(--text)]">
          {c.percent}%
        </p>
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
          {c.owned} of {c.total} collected
        </p>
      </div>
      <div className="relative mt-3 h-2 rounded-full bg-[var(--track-bg)]">
        <div
          className="h-full rounded-full bg-[var(--accent)]"
          style={{ width: `${c.percent}%` }}
        />
        {MILESTONES.map((m) => (
          <span
            key={m}
            aria-hidden
            className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${
              c.percent >= m
                ? "border-[var(--accent)] bg-[var(--accent)]"
                : "border-[var(--line-strong)] bg-[var(--bg)]"
            }`}
            style={{ left: `${m}%` }}
          />
        ))}
      </div>
      <ol className="mt-4 grid grid-cols-2 gap-2 text-[12px]">
        {MILESTONES.map((m) => {
          const done = c.percent >= m;
          return (
            <li
              key={m}
              className={`flex items-start gap-2 rounded-xl border px-2.5 py-2 ${
                done ? "border-[var(--accent)]/50" : "border-[var(--line)]"
              }`}
            >
              <span
                className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full ${
                  done
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "border border-[var(--line-strong)]"
                }`}
              >
                {done && <Check aria-hidden className="h-3 w-3" />}
              </span>
              <span>
                <span className="block font-mono text-[11px] text-[var(--text)]">
                  {m}%
                </span>
                <span className="block leading-snug text-[var(--text-dim)]">
                  {MILESTONE_REWARD[m].label}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      {set.next && (
        <p className="mt-3 text-center text-[12px] text-[var(--text-dim)]">
          {set.next.books} more book{set.next.books === 1 ? "" : "s"} to{" "}
          {set.next.milestone}%
        </p>
      )}
      <ul
        className="mt-3 flex flex-wrap justify-center gap-1.5"
        aria-label="By finish"
      >
        {FINISHES_DESC.map((f) => (
          <li
            key={f}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-dim)]"
          >
            <span className={`${FINISH_STYLES[f].gem} !h-2 !w-2`} aria-hidden />
            {c.byFinish[f]} {FINISH_STYLES[f].label}
          </li>
        ))}
      </ul>
    </section>
  );
}

const Slot = memo(function Slot({
  entry,
}: {
  entry: SetDetail["books"][number];
}) {
  const num = `#${String(entry.number).padStart(3, "0")}`;
  return (
    <li className="[contain-intrinsic-size:auto_220px] [content-visibility:auto]">
      <Link
        to="/card/$id"
        params={{ id: String(entry.card.id) }}
        aria-label={`${num} ${entry.card.title}${entry.owned ? "" : ", not collected"}`}
        className="block no-underline"
      >
        <div className={entry.owned ? "" : "opacity-40 grayscale"}>
          <Card
            card={entry.card}
            interactive={false}
            coverLoading="lazy"
            className="w-full"
          />
        </div>
        <span className="mt-1.5 flex items-center justify-center gap-1 truncate font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-faint)]">
          {entry.owned && entry.card.plate && (
            <span
              className={`${FINISH_STYLES[entry.card.plate.finish].gem} !h-1.5 !w-1.5`}
              aria-hidden
            />
          )}
          {num}
        </span>
      </Link>
    </li>
  );
});
