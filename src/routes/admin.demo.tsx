import { useState } from "react";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { FlaskConical } from "lucide-react";
import type { ResetScope } from "@/server/demo-scopes";
import type { PuzzleMode } from "@/lib/puzzle/types";
import { AdminForbidden } from "@/components/AdminForbidden";
import { checkAdminFn } from "@/server/admin";
import { demoGrantPackFn, demoResetFn, demoStateFn } from "@/server/demo";

/**
 * /admin/demo — DEMO MODE, for the admin only (enforced on the server by
 * every demo endpoint; this page is just the controls). Everything here
 * acts on the admin's own account: reset progress, replay any date and
 * mode as an unstored demo puzzle, grant packs, redo onboarding.
 */
export const Route = createFileRoute("/admin/demo")({
  loader: async () => {
    const status = await checkAdminFn();
    if (!status.signedIn)
      throw redirect({ to: "/sign-in", search: { redirect: "/admin/demo" } });
    return { status, state: status.isAdmin ? await demoStateFn() : null };
  },
  component: DemoPage,
});

const RESETS: ReadonlyArray<{
  scope: ResetScope;
  label: string;
  hint: string;
}> = [
  {
    scope: "everything",
    label: "Reset everything",
    hint: "Cards, packs, puzzle plays and onboarding",
  },
  { scope: "cards", label: "Clear my cards", hint: "Empty the binder" },
  {
    scope: "packs",
    label: "Clear my packs",
    hint: "Opened and unopened; today's free pack can be claimed again",
  },
  {
    scope: "puzzle",
    label: "Clear puzzle plays",
    hint: "Today's real puzzle pack can be earned again",
  },
  {
    scope: "onboarding",
    label: "Redo onboarding",
    hint: "Remove imported cards + First Edition, then re-import",
  },
];

function DemoPage() {
  const { status, state: initial } = Route.useLoaderData();
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [date, setDate] = useState(initial?.today ?? "");
  const [mode, setMode] = useState<PuzzleMode>(initial?.todayMode ?? "highest");
  if (!status.isAdmin || !state) return <AdminForbidden email={status.email} />;

  async function run(label: string, fn: () => Promise<typeof state>) {
    setBusy(true);
    setNote(null);
    try {
      setState(await fn());
      setNote(`${label}: done`);
      // Local game saves would otherwise resume a cleared game.
      if (label.startsWith("Reset") || label.startsWith("Clear puzzle")) {
        Object.keys(localStorage)
          .filter((k) => k.startsWith("tome-daily:"))
          .forEach((k) => localStorage.removeItem(k));
      }
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const cardsTotal =
    (state.cards.bound ?? 0) +
    (state.cards.reading ?? 0) +
    (state.cards.proof ?? 0);

  return (
    <main className="page-wrap mx-auto max-w-xl space-y-4 px-4 pb-[calc(var(--chrome-bottom)+2rem)] pt-5 sm:pt-10">
      <header className="text-center">
        <p className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pink)] bg-[rgba(255,138,216,0.12)] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--pink)]">
          <FlaskConical aria-hidden className="h-3.5 w-3.5" /> Admin only
        </p>
        <h1 className="display mt-2 text-[2rem] font-black leading-none text-[var(--text)]">
          Demo
        </h1>
        <p className="mx-auto mt-2 max-w-[22rem] text-[13px] leading-snug text-[var(--text-dim)]">
          Touches only your own account. Demo puzzles are never stored and never
          change the real daily.
        </p>
      </header>

      <section aria-label="State">
        <dl className="grid grid-cols-2 gap-2">
          <Fact
            k="Today"
            v={prettyDay(state.today)}
            sub={modeLabel(state.todayMode)}
          />
          <Fact
            k="My cards"
            v={cardsTotal}
            sub={`${state.cards.bound ?? 0} read · ${state.cards.reading ?? 0} reading · ${state.cards.proof ?? 0} unread`}
          />
          <Fact k="Packs waiting" v={state.unopenedPacks} sub="unopened" />
          <Fact
            k="Hardcover"
            v={state.imported ? `@${state.hardcoverUsername}` : "—"}
            sub={state.imported ? "imported" : "not imported"}
          />
        </dl>
        <p className="mt-2 text-center font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
          Pool {state.pool} books · {state.plays} puzzle plays
        </p>
      </section>

      <section className="panel space-y-3 rounded-3xl p-4">
        <h2 className="display text-base font-bold text-[var(--text)]">
          Play any day, any mode
        </h2>
        <label className="block min-w-0 text-xs text-[var(--text-dim)]">
          Date
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="input-field mt-1 block min-h-[44px] w-full min-w-0 max-w-full appearance-none rounded-xl px-3 text-left"
          />
        </label>
        <div>
          <p className="text-xs text-[var(--text-dim)]">Mode</p>
          <div
            className="mt-1 flex flex-wrap gap-1.5"
            role="radiogroup"
            aria-label="Mode"
          >
            {state.modes.map((m) => (
              <button
                key={m.mode}
                type="button"
                role="radio"
                aria-checked={mode === m.mode}
                onClick={() => setMode(m.mode)}
                className={`chip rounded-full border px-3 text-[12px] ${
                  mode === m.mode
                    ? "border-[var(--text)] bg-[var(--text)] text-[var(--bg)]"
                    : "border-[var(--line)] bg-[var(--panel)] text-[var(--text-dim)]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <Link
          to="/"
          search={{
            demo: 1,
            date,
            mode,
            salt: Math.random().toString(36).slice(2, 8),
          }}
          className="btn-primary w-full rounded-2xl text-sm no-underline"
        >
          Play a fresh demo board
        </Link>
        <p className="text-center text-xs text-[var(--text-dim)]">
          Each tap is a new board. Finishing one grants a demo puzzle pack.
        </p>
      </section>

      <section className="panel space-y-3 rounded-3xl p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="display text-base font-bold text-[var(--text)]">
            Packs
          </h2>
          <Link
            to="/packs"
            className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent)] no-underline"
          >
            Open packs →
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            disabled={busy}
            onClick={() =>
              void run("Grant daily pack", () =>
                demoGrantPackFn({ data: { kind: "daily" } }),
              )
            }
            className="btn-secondary rounded-2xl text-sm"
          >
            + Daily pack
          </button>
          <button
            disabled={busy}
            onClick={() =>
              void run("Grant puzzle pack", () =>
                demoGrantPackFn({ data: { kind: "puzzle" } }),
              )
            }
            className="btn-secondary rounded-2xl text-sm"
          >
            + Puzzle pack
          </button>
        </div>
      </section>

      <section className="panel space-y-2 rounded-3xl p-4">
        <h2 className="display text-base font-bold text-[var(--text)]">
          Reset my state
        </h2>
        {RESETS.map((r) => (
          <button
            key={r.scope}
            disabled={busy}
            onClick={() =>
              void run(r.label, () => demoResetFn({ data: { scope: r.scope } }))
            }
            className={`flex min-h-[52px] w-full items-center rounded-2xl border px-4 py-2.5 text-left ${r.scope === "everything" ? "border-[color:var(--danger)]/50" : "border-[var(--line)]"}`}
          >
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-[var(--text)]">
                {r.label}
              </span>
              <span className="block text-xs leading-snug text-[var(--text-dim)]">
                {r.hint}
              </span>
            </span>
          </button>
        ))}
        <Link
          to="/welcome"
          className="btn-secondary mt-1 w-full rounded-2xl text-sm no-underline"
        >
          Go to Hardcover onboarding
        </Link>
      </section>

      {note && (
        <p
          role="status"
          className="sticky bottom-[calc(var(--chrome-bottom)+0.5rem)] mx-auto w-fit rounded-full border border-[var(--line)] bg-[var(--panel)] px-4 py-2 text-center font-mono text-xs text-[var(--text)] shadow-lg"
        >
          {note}
        </p>
      )}
    </main>
  );
}

function prettyDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function modeLabel(mode: string): string {
  return mode.charAt(0).toUpperCase() + mode.slice(1);
}

function Fact({ k, v, sub }: { k: string; v: string | number; sub?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5">
      <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--text-faint)]">
        {k}
      </dt>
      <dd className="display mt-0.5 truncate text-lg font-bold leading-tight text-[var(--text)]">
        {v}
      </dd>
      {sub && (
        <dd className="text-[11px] leading-snug text-[var(--text-dim)]">
          {sub}
        </dd>
      )}
    </div>
  );
}
