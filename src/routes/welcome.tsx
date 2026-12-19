import { useState } from "react";
import {
  Link,
  createFileRoute,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import { Download } from "lucide-react";
import type { ImportResult } from "@/server/import";
import { importLibraryFn, onboardingStateFn } from "@/server/import";
import { listPacksFn } from "@/server/packs";

/**
 * /welcome — onboarding. Hardcover is the one import path: enter your
 * Hardcover username, we read your PUBLIC shelves (Read → read cards,
 * Currently Reading → reading, Want to Read → unread), then open a First
 * Edition pack of five of your own books, rarest first.
 */
export const Route = createFileRoute("/welcome")({
  loader: async () => {
    const state = await onboardingStateFn();
    if (!state.signedIn)
      throw redirect({ to: "/sign-in", search: { redirect: "/welcome" } });
    return { state };
  },
  component: WelcomePage,
});

function WelcomePage() {
  const { state } = Route.useLoaderData();
  const navigate = useNavigate();
  const [username, setUsername] = useState(
    state.hardcoverUsername ?? state.fixtureUsername ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      setResult(await importLibraryFn({ data: { username } }));
    } catch {
      setResult({
        ok: false,
        summary: null,
        error: "Import failed. Try again in a minute.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function openFirstEdition() {
    const packs = await listPacksFn();
    const pack = packs.find((p) => p.kind === "first_edition") ?? packs[0];
    if (pack) void navigate({ to: "/packs/$id", params: { id: pack.id } });
    else void navigate({ to: "/binder" });
  }

  const s = result?.summary;
  return (
    <main className="page-wrap flex justify-center px-4 pb-10 pt-5 sm:pt-10">
      <div className="w-full max-w-md">
        <header className="text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]">
            Ex Libris
          </p>
          <h1 className="display text-holo mt-1.5 text-[2rem] font-black leading-none sm:text-5xl">
            Your shelf
          </h1>
          <p className="mx-auto mt-2 max-w-[22rem] text-[15px] leading-snug text-[var(--text)]">
            Every book you&rsquo;ve read on Hardcover becomes your own numbered
            card.
          </p>
        </header>

        {!s ? (
          <form onSubmit={run} className="panel mt-6 rounded-3xl p-5">
            <label
              htmlFor="hc"
              className="text-sm font-semibold text-[var(--text)]"
            >
              Hardcover username
            </label>
            <div className="mt-2 flex items-center gap-2 rounded-2xl border border-[var(--input-border)] bg-[var(--input-bg)] px-3">
              <span className="font-mono text-sm text-[var(--text-faint)]">
                hardcover.app/@
              </span>
              <input
                id="hc"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent py-3 text-base text-[var(--text)] outline-none"
                placeholder="yourname"
              />
            </div>
            <p className="mt-2 text-xs text-[var(--text-dim)]">
              Your library must be public on Hardcover. We only read it; nothing
              is posted.
              {state.fixtureUsername && (
                <>
                  {" "}
                  <span className="text-[var(--pink)]">
                    Local dev has no Hardcover token: use “
                    {state.fixtureUsername}”.
                  </span>
                </>
              )}
            </p>
            {result?.error && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-[color:var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]"
              >
                {result.error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || !username.trim()}
              className="btn-primary mt-4 w-full rounded-2xl text-sm"
            >
              <Download aria-hidden className="h-4 w-4" />
              {busy
                ? "Reading your shelves…"
                : state.imported
                  ? "Import again"
                  : "Import my library"}
            </button>
          </form>
        ) : (
          <div className="panel mt-6 rounded-3xl p-5 text-center">
            <p className="eyebrow">Imported @{s.username}</p>
            <ul className="mt-4 grid grid-cols-3 gap-2">
              <Stat n={s.read} label="Read" />
              <Stat n={s.reading} label="Reading" />
              <Stat n={s.wantToRead} label="Unread" />
            </ul>
            <p className="mt-3 text-xs text-[var(--text-dim)]">
              {s.newCards} new cards in your binder
              {s.skipped ? ` · ${s.skipped} skipped (missing data)` : ""}
            </p>
            {s.firstEditionPack ? (
              <button
                type="button"
                onClick={() => void openFirstEdition()}
                className="btn-primary mt-5 w-full rounded-2xl text-sm"
              >
                Open your First Edition
              </button>
            ) : (
              <Link
                to="/binder"
                className="btn-primary mt-5 inline-flex w-full rounded-2xl text-sm no-underline"
              >
                Open your binder
              </Link>
            )}
          </div>
        )}

        <p className="mt-6 text-center text-xs text-[var(--text-dim)]">
          Not on Hardcover?{" "}
          <Link to="/" className="text-[var(--text)]">
            Start with today&rsquo;s puzzle
          </Link>{" "}
          and your free daily pack instead.
        </p>
      </div>
    </main>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <li className="rounded-2xl border border-[var(--line)] py-3">
      <span className="display block text-2xl font-black text-[var(--text)]">
        {n}
      </span>
      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
        {label}
      </span>
    </li>
  );
}
