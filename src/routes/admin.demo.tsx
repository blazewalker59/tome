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

  return (
    <main className="page-wrap space-y-5 px-4 pb-16 pt-6 sm:pt-10">
      <header>
        <p className="inline-flex items-center gap-2 rounded-full border border-[var(--pink)] bg-[rgba(255,138,216,0.12)] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--pink)]">
          <FlaskConical aria-hidden className="h-3.5 w-3.5" /> Demo mode · admin
          only
        </p>
        <h1 className="display mt-3 text-3xl font-black text-[var(--text)]">
          Run the flow again
        </h1>
        <p className="mt-2 text-sm text-[var(--text-dim)]">
          Everything here touches only your own account. Demo puzzles are never
          stored and never change the real daily for anyone.
        </p>
      </header>

      <section className="panel rounded-3xl p-5">
        <dl className="grid grid-cols-2 gap-2 font-mono text-xs sm:grid-cols-4">
          <Fact k="Today" v={`${state.today} · ${state.todayMode}`} />
          <Fact
            k="My cards"
            v={`${state.cards.bound ?? 0} read · ${state.cards.reading ?? 0} reading · ${state.cards.proof ?? 0} unread`}
          />
          <Fact k="Packs waiting" v={state.unopenedPacks} />
          <Fact
            k="Hardcover"
            v={state.imported ? `@${state.hardcoverUsername}` : "not imported"}
          />
        </dl>
        <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
          Pool {state.pool} books · {state.plays} puzzle plays recorded
        </p>
      </section>

      <section className="panel space-y-3 rounded-3xl p-5">
        <h2 className="display text-lg font-bold text-[var(--text)]">
          Play any day, any mode
        </h2>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-[var(--text-dim)]">
            Date
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="input-field mt-1 w-full rounded-xl px-3"
            />
          </label>
          <label className="text-xs text-[var(--text-dim)]">
            Mode
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as PuzzleMode)}
              className="input-field mt-1 w-full rounded-xl px-3"
            >
              {state.modes.map((m) => (
                <option key={m.mode} value={m.mode}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Link
          to="/daily"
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
        <p className="text-xs text-[var(--text-dim)]">
          Each tap is a new board. Finishing one grants you a demo puzzle pack.
        </p>
      </section>

      <section className="panel space-y-2 rounded-3xl p-5">
        <h2 className="display text-lg font-bold text-[var(--text)]">Packs</h2>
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
        <Link
          to="/packs"
          className="block text-center font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)] no-underline"
        >
          Open packs →
        </Link>
      </section>

      <section className="panel space-y-2 rounded-3xl p-5">
        <h2 className="display text-lg font-bold text-[var(--text)]">
          Reset my state
        </h2>
        {RESETS.map((r) => (
          <button
            key={r.scope}
            disabled={busy}
            onClick={() =>
              void run(r.label, () => demoResetFn({ data: { scope: r.scope } }))
            }
            className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left ${r.scope === "everything" ? "border-[color:var(--danger)]/50" : "border-[var(--line)]"}`}
          >
            <span>
              <span className="block text-sm font-semibold text-[var(--text)]">
                {r.label}
              </span>
              <span className="block text-xs text-[var(--text-dim)]">
                {r.hint}
              </span>
            </span>
          </button>
        ))}
        <Link
          to="/welcome"
          className="btn-secondary mt-2 w-full rounded-2xl text-sm no-underline"
        >
          Go to Hardcover onboarding
        </Link>
        {note && (
          <p className="pt-1 text-center font-mono text-xs text-[var(--text-dim)]">
            {note}
          </p>
        )}
      </section>
    </main>
  );
}

function Fact({ k, v }: { k: string; v: string | number }) {
  return (
    <div className="rounded-xl border border-[var(--line)] p-2.5">
      <dt className="text-[9px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
        {k}
      </dt>
      <dd className="mt-0.5 text-[var(--text)]">{v}</dd>
    </div>
  );
}
