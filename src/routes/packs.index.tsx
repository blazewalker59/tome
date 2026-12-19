import { useEffect, useState } from "react";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import type { PackKind } from "@/db/schema";
import { Booster } from "@/components/Booster";
import { secondsUntilNextDay } from "@/lib/puzzle/schedule";
import { preloadPack3D } from "@/components/packs/Pack3D";
import { prefersReducedMotion } from "@/lib/ui/holo-tilt";
import { listPacksFn } from "@/server/packs";

/**
 * /packs — what's waiting to be opened. Earned only: a free pack every Tome
 * day, one more for finishing the daily, and a First Edition after a
 * Hardcover import.
 */

export const PACK_LOOK: Record<
  PackKind,
  { genre: string; series: string; name: string }
> = {
  daily: { genre: "sci-fi", series: "Tome · Daily", name: "Daily" },
  puzzle: { genre: "literary", series: "Tome · Puzzle", name: "Puzzle" },
  first_edition: {
    genre: "nonfiction",
    series: "Your shelf",
    name: "First Edition",
  },
};

export const Route = createFileRoute("/packs/")({
  loader: async () => {
    try {
      return { packs: await listPacksFn() };
    } catch {
      throw redirect({ to: "/sign-in", search: { redirect: "/packs" } });
    }
  },
  component: PacksPage,
});

function useCountdown(): string {
  const [s, setS] = useState(() => secondsUntilNextDay());
  useEffect(() => {
    const t = setInterval(() => setS(secondsUntilNextDay()), 30_000);
    return () => clearInterval(t);
  }, []);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function PacksPage() {
  // Warm the 3D pack chunk while you choose (never on reduced motion).
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const ric =
      window.requestIdleCallback ??
      ((f: () => void) => window.setTimeout(f, 800));
    ric(() => preloadPack3D());
  }, []);
  const { packs } = Route.useLoaderData();
  const next = useCountdown();
  return (
    <main className="page-wrap px-4 pb-10 pt-5 sm:pt-10">
      <header className="text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]">
          Packs
        </p>
        <h1 className="display text-holo mt-1.5 text-[2rem] font-black leading-none sm:text-5xl">
          {packs.length > 0 ? `${packs.length} to open` : "All opened"}
        </h1>
        <p className="mx-auto mt-2 max-w-[22rem] text-[15px] leading-snug text-[var(--text)]">
          Five books you don&rsquo;t own yet, in every pack.
        </p>
      </header>

      {packs.length === 0 ? (
        <div className="mx-auto mt-6 max-w-[220px] text-center">
          <div className="opacity-30 grayscale" aria-hidden>
            <Booster
              name="Tomorrow"
              slug="daily"
              genreTags={["sci-fi"]}
              series="Tome · Daily"
              meta="5 cards"
            />
          </div>
        </div>
      ) : (
        <ul className="mx-auto mt-6 flex max-w-3xl flex-wrap justify-center gap-x-4 gap-y-6">
          {packs.map((p, i) => {
            const look = PACK_LOOK[p.kind];
            return (
              <li key={p.id} className="w-[calc(50%-0.5rem)] max-w-[180px]">
                <Link
                  to="/packs/$id"
                  params={{ id: p.id }}
                  aria-label={`Open ${p.label}`}
                  className="block no-underline transition active:scale-[0.98]"
                >
                  <Booster
                    name={look.name}
                    slug={p.kind}
                    genreTags={[look.genre]}
                    series={look.series}
                    meta={p.kind === "first_edition" ? "Your 5" : "5 cards"}
                    live={i === 0}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-6 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
        Next free pack in {next}
      </p>
      <div className="mt-3 text-center">
        <Link
          to="/"
          className="btn-secondary inline-flex rounded-2xl px-6 text-sm no-underline"
        >
          Play today&rsquo;s puzzle
        </Link>
      </div>
    </main>
  );
}
