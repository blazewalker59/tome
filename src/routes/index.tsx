import { Link, createFileRoute } from "@tanstack/react-router";
import type { DemoParams } from "@/server/daily";
import type { PuzzleMode } from "@/lib/puzzle/types";
import { TrioGame } from "@/components/daily/TrioGame";
import { WordGame } from "@/components/daily/WordGame";
import { PUZZLE_MODES } from "@/db/schema";
import { isValidDate } from "@/lib/puzzle/schedule";
import { getDailyFn } from "@/server/daily";

/**
 * / — Play: today's puzzle IS the home page. Public; no account needed.
 *
 * There is no date in the URL for players: the server decides which Tome day
 * it is (midnight America/New_York) and future days are unreachable. The
 * only parameters are the admin demo's (`?demo=1&date=&mode=&salt=`), and
 * the server rejects those with 401/403 unless the caller is an admin.
 */

interface DailySearch {
  demo?: 1;
  date?: string;
  mode?: PuzzleMode;
  salt?: string;
}

function parseSearch(s: Record<string, unknown>): DailySearch {
  if (String(s.demo) !== "1") return {};
  const out: DailySearch = { demo: 1 };
  if (typeof s.date === "string" && isValidDate(s.date)) out.date = s.date;
  if (PUZZLE_MODES.includes(s.mode as PuzzleMode))
    out.mode = s.mode as PuzzleMode;
  if (typeof s.salt === "string" && s.salt.length <= 40) out.salt = s.salt;
  return out;
}

function demoParams(s: DailySearch): DemoParams | undefined {
  if (!s.demo || !s.date || !s.mode) return undefined;
  return { date: s.date, mode: s.mode, salt: s.salt ?? "" };
}

export const Route = createFileRoute("/")({
  validateSearch: parseSearch,
  loaderDeps: ({ search }) => ({ demo: demoParams(search) }),
  loader: async ({ deps }) => {
    try {
      return {
        view: await getDailyFn({ data: { demo: deps.demo } }),
        error: null,
      };
    } catch (err) {
      return {
        view: null,
        error: err instanceof Error ? err.message : "Puzzle unavailable",
      };
    }
  },
  head: () => ({ meta: [{ title: "Tome Daily" }] }),
  component: DailyPage,
});

function DailyPage() {
  const { view, error } = Route.useLoaderData();
  const search = Route.useSearch();
  const demo = demoParams(search);

  if (!view) {
    return (
      <main className="page-wrap px-4 py-16 text-center">
        <p className="eyebrow">Tome Daily</p>
        <h1 className="display mt-3 text-2xl font-bold text-[var(--text)]">
          {/authori[sz]ed|authenticated/i.test(error ?? "")
            ? "Demo mode is admin-only"
            : "Today's shelf isn't stocked yet"}
        </h1>
        <p className="mt-3 text-sm text-[var(--text-dim)]">{error}</p>
        <Link
          to="/"
          className="btn-secondary mt-6 inline-flex rounded-2xl px-6 text-sm no-underline"
        >
          Home
        </Link>
      </main>
    );
  }

  const key = `${view.date}|${view.mode}|${demo?.salt ?? "live"}`;
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-4 sm:pt-10">
      {!view.signedIn && !view.demo && <Intro />}
      {view.trio ? (
        <TrioGame key={key} view={view} demo={demo} />
      ) : (
        <WordGame key={key} view={view} demo={demo} />
      )}
    </main>
  );
}

/** One slim line for newcomers: what this is, and why sign in. */
function Intro() {
  return (
    <Link
      to="/sign-in"
      className="mx-auto mb-3 flex w-fit items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface-muted)] py-1 pl-3.5 pr-1 text-[12px] text-[var(--text-dim)] no-underline"
    >
      Keep today&rsquo;s books as cards
      <span className="rounded-full bg-[var(--text)] px-2.5 py-1 text-[11px] font-bold text-[var(--bg)]">
        Sign in
      </span>
    </Link>
  );
}
