import { useEffect } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Difficulty } from "@/lib/puzzle/generate";
import { DailyPuzzle } from "@/components/daily/DailyPuzzle";
import { isValidDate } from "@/lib/puzzle/generate";
import { getDailyBoardFn } from "@/server/daily";

/**
 * /daily — the daily rating puzzle. Public; no account needed.
 *
 * `?date=YYYY-MM-DD` picks the day. Without it, the page resolves the
 * player's *local* date on the client and replaces the URL, so midnight
 * rolls over where the player is rather than in UTC. `?difficulty=` lets
 * the prototype force a tier regardless of weekday.
 */

interface DailySearch {
  date?: string;
  difficulty?: Difficulty;
}

const DIFFICULTIES = ["easy", "medium", "hard"] as const;

function parseSearch(search: Record<string, unknown>): DailySearch {
  const out: DailySearch = {};
  if (typeof search.date === "string" && isValidDate(search.date)) {
    out.date = search.date;
  }
  if (DIFFICULTIES.includes(search.difficulty as Difficulty)) {
    out.difficulty = search.difficulty as Difficulty;
  }
  return out;
}

function localToday(): string {
  // en-CA formats as YYYY-MM-DD in the device's time zone.
  return new Date().toLocaleDateString("en-CA");
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const Route = createFileRoute("/daily")({
  validateSearch: parseSearch,
  loaderDeps: ({ search }) => ({
    date: search.date,
    difficulty: search.difficulty,
  }),
  loader: async ({ deps }) => ({
    board: deps.date
      ? await getDailyBoardFn({
          data: { date: deps.date, difficulty: deps.difficulty },
        })
      : null,
  }),
  head: () => ({ meta: [{ title: "Tome Daily · rating puzzle" }] }),
  component: DailyPage,
});

function DailyPage() {
  const { board } = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  useEffect(() => {
    if (!search.date) {
      void navigate({
        search: (prev) => ({ ...prev, date: localToday() }),
        replace: true,
      });
    }
  }, [search.date, navigate]);

  if (!board) {
    return (
      <main className="page-wrap px-4 pt-10 text-center text-sm text-[var(--text-dim)]">
        Shuffling today's shelf…
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-5 sm:pt-10">
      <DailyPuzzle
        key={`${board.date}|${search.difficulty ?? ""}`}
        board={board}
        difficultyOverride={search.difficulty}
        footer={
          <PrototypeControls date={board.date} difficulty={search.difficulty} />
        }
      />
    </main>
  );
}

/** Prototype-only: hop between days and force a difficulty. */
function PrototypeControls({
  date,
  difficulty,
}: {
  date: string;
  difficulty?: Difficulty;
}) {
  return (
    <nav
      aria-label="Prototype controls"
      className="mt-4 flex flex-wrap items-center justify-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]"
    >
      <Link
        to="/daily"
        search={{ date: shiftDate(date, -1), difficulty }}
        className="chip rounded-full px-3 no-underline"
      >
        <ChevronLeft aria-hidden className="h-3 w-3" /> Prev day
      </Link>
      <Link
        to="/daily"
        search={{ date: shiftDate(date, 1), difficulty }}
        className="chip rounded-full px-3 no-underline"
      >
        Next day <ChevronRight aria-hidden className="h-3 w-3" />
      </Link>
      {(["auto", ...DIFFICULTIES] as const).map((d) => (
        <Link
          key={d}
          to="/daily"
          search={{ date, difficulty: d === "auto" ? undefined : d }}
          className={`chip rounded-full px-3 no-underline ${(difficulty ?? "auto") === d ? "is-active" : ""}`}
        >
          {d}
        </Link>
      ))}
    </nav>
  );
}
