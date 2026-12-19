import { Link, createFileRoute } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { PACK_PALETTE, lookFor } from "@/lib/packs/palette";
import { listSetsFn } from "@/server/sets";

/**
 * /sets — the four starter sets. Each is a fixed, numbered checklist; packs
 * are opened from the one you pick. Anyone can browse; signed-in players see
 * their completion.
 */
export const Route = createFileRoute("/sets/")({
  loader: async () => ({ sets: await listSetsFn() }),
  component: SetsPage,
});

function SetsPage() {
  const { sets } = Route.useLoaderData();
  return (
    <main className="page-wrap mx-auto max-w-xl px-4 pb-8 pt-5 sm:pt-10">
      <header className="text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]">
          Starter sets
        </p>
        <h1 className="display text-holo mt-1.5 text-[2rem] font-black leading-none sm:text-5xl">
          Sets
        </h1>
        <p className="mx-auto mt-2 max-w-[22rem] text-[15px] leading-snug text-[var(--text)]">
          Pick a set when you open a pack. Every book can come in any finish.
        </p>
      </header>

      <ul className="mt-6 space-y-3">
        {sets.map((s) => {
          const pal = PACK_PALETTE[lookFor(s.slug)];
          const c = s.completion;
          return (
            <li key={s.slug}>
              <Link
                to="/sets/$slug"
                params={{ slug: s.slug }}
                className="panel flex items-center gap-4 rounded-3xl p-3 pr-4 no-underline transition active:scale-[0.99]"
              >
                <span
                  aria-hidden
                  className="grid h-20 w-14 shrink-0 place-items-center rounded-xl font-mono text-[11px] font-bold shadow-lg"
                  style={{
                    background: `linear-gradient(160deg, ${pal.foil[0]}, ${pal.foil[1]})`,
                    color: pal.ink,
                  }}
                >
                  {s.code}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="display block text-[17px] font-bold leading-tight text-[var(--text)]">
                    {s.name}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-[12px] leading-snug text-[var(--text-dim)]">
                    {s.pitch}
                  </span>
                  {c ? (
                    <span className="mt-2 flex items-center gap-2">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--track-bg)]">
                        <span
                          className="block h-full rounded-full bg-[var(--accent)]"
                          style={{ width: `${c.percent}%` }}
                        />
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-dim)]">
                        {c.owned}/{c.total}
                      </span>
                    </span>
                  ) : (
                    <span className="mt-1.5 block font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                      {s.total} books
                    </span>
                  )}
                </span>
                <ChevronRight
                  aria-hidden
                  className="h-4 w-4 shrink-0 text-[var(--text-faint)]"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
