import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import type { PackKind } from "@/db/schema";
import { Booster } from "@/components/Booster";
import { listPacksFn } from "@/server/packs";

/**
 * /packs — packs waiting to be opened. Packs are earned only: one free pack
 * per Tome day, one for finishing the daily puzzle, and a First Edition
 * after a Hardcover import.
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

function PacksPage() {
  const { packs } = Route.useLoaderData();
  return (
    <main className="page-wrap px-4 pb-16 pt-6 sm:pt-10">
      <p className="eyebrow">Packs</p>
      <h1 className="display mt-2 text-4xl font-black text-[var(--text)]">
        {packs.length > 0 ? `${packs.length} to open` : "All opened"}
      </h1>
      <p className="mt-2 max-w-xl text-sm text-[var(--text-dim)]">
        A free pack every day, one more for finishing the daily puzzle. Packs
        bring unread books to discover; reading them turns them into full cards.
      </p>

      {packs.length === 0 ? (
        <div className="panel mt-8 rounded-3xl p-6 text-center">
          <p className="text-sm text-[var(--text)]">No packs waiting.</p>
          <p className="mt-1 text-xs text-[var(--text-dim)]">
            Tomorrow&rsquo;s free pack arrives at midnight ET.
          </p>
          <Link
            to="/daily"
            className="btn-primary mt-5 inline-flex rounded-2xl px-6 text-sm no-underline"
          >
            Play today&rsquo;s puzzle
          </Link>
        </div>
      ) : (
        <ul className="mt-8 grid grid-cols-2 gap-5 sm:grid-cols-4">
          {packs.map((p, i) => {
            const look = PACK_LOOK[p.kind];
            return (
              <li key={p.id}>
                <Link
                  to="/packs/$id"
                  params={{ id: p.id }}
                  aria-label={`Open ${p.label}`}
                  className="block no-underline transition hover:-translate-y-1"
                >
                  <Booster
                    name={look.name}
                    slug={p.kind}
                    genreTags={[look.genre]}
                    series={look.series}
                    meta={p.kind === "first_edition" ? "Your 5" : "5 cards"}
                    live={i === 0}
                  />
                  <p className="mt-2 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                    {p.ref.startsWith("demo:")
                      ? "Demo grant"
                      : p.kind === "first_edition"
                        ? "From Hardcover"
                        : p.ref}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
