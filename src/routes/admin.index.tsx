import { useState } from "react";
import {
  Link,
  createFileRoute,
  redirect,
  useRouter,
} from "@tanstack/react-router";
import { FlaskConical } from "lucide-react";
import { AdminForbidden } from "@/components/AdminForbidden";
import { checkAdminFn } from "@/server/admin";
import { syncSetsFn } from "@/server/sets";
import {
  catalogStatsFn,
  finalizeCatalogFn,
  probeHardcoverFn,
  qualityReportFn,
  reseedPageFn,
  syncBookDetailsFn,
} from "@/server/catalog-admin";

/**
 * /admin — catalog operations. The reseed runs in the Worker (the only place
 * the Hardcover token exists), one page of 100 books per request so the
 * page can show progress and no request runs long.
 */
export const Route = createFileRoute("/admin/")({
  loader: async () => {
    const status = await checkAdminFn();
    if (!status.signedIn)
      throw redirect({ to: "/sign-in", search: { redirect: "/admin" } });
    return { status, stats: status.isAdmin ? await catalogStatsFn() : null };
  },
  component: AdminPage,
});

const RESEED_PAGES = 20;

function AdminPage() {
  const { status, stats } = Route.useLoaderData();
  const router = useRouter();
  const [log, setLog] = useState<Array<string>>([]);
  const [busy, setBusy] = useState(false);
  const [probe, setProbe] = useState<Awaited<
    ReturnType<typeof probeHardcoverFn>
  > | null>(null);
  if (!status.isAdmin || !stats) return <AdminForbidden email={status.email} />;

  const say = (line: string) => setLog((l) => [...l, line]);

  async function runSync() {
    setBusy(true);
    setLog([]);
    try {
      const r = await syncSetsFn();
      for (const s of r.sets)
        say(
          `${s.slug}: ${s.books} books${s.missing.length ? ` · missing: ${s.missing.join("; ")}` : ""}`,
        );
      say(
        !r.live
          ? "No Hardcover token here, so missing books weren't looked up"
          : r.added.length
            ? `Added from Hardcover: ${r.added.join("; ")}`
            : "Nothing new needed from Hardcover",
      );
      for (const e of r.errors) say(`Lookup failed: ${e}`);
      await router.invalidate();
    } catch (e) {
      say(`Sync failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function syncDetails(dryRun: boolean) {
    setBusy(true);
    setLog([]);
    try {
      let offset = 0;
      let series = 0;
      let filled = 0;
      const changes: Array<string> = [];
      const dropped: Array<string> = [];
      let titles = 0;
      let covers = 0;
      for (let guard = 0; guard < 100; guard++) {
        const r = await syncBookDetailsFn({ data: { offset, dryRun } });
        if (!r.live) {
          say("No Hardcover token here, so nothing was fetched");
          break;
        }
        series += r.withSeries;
        filled += r.filled;
        for (const c of r.changes) {
          if (c.newTitle) titles++;
          if (c.newCoverUrl) covers++;
          changes.push(
            `#${c.id} ${c.title}${c.newTitle ? ` → ${c.newTitle}` : ""}${c.newCoverUrl ? ` · cover ${c.coverUrl ?? "none"} → ${c.newCoverUrl}` : ""} (${c.reasons.join("; ")}; from ${c.edition})`,
          );
        }
        for (const d of r.dropped) dropped.push(d);
        say(`${r.processed} of ${r.total} books`);
        offset = r.processed;
        if (r.done) break;
      }
      say(
        `${dryRun ? "Dry run (nothing written)" : "Done"}: ${titles} titles, ${covers} covers${dryRun ? " would change" : " fixed"}${dryRun ? "" : `; ${series} in a series; ${filled} descriptions added`}`,
      );
      if (dropped.length)
        say(
          `${dryRun ? "Would leave" : "Left"} the puzzle pool (no English edition): ${dropped.join("; ")}`,
        );
      for (const c of changes) say(c);
    } catch (e) {
      say(`Details sync failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function runQuality() {
    setBusy(true);
    setLog([]);
    try {
      const r = await qualityReportFn();
      say(
        `Checked ${r.checked} books · ${r.flagged.length} flagged · ${
          Object.entries(r.counts)
            .map(([k, v]) => `${k} ${v}`)
            .join(", ") || "all clean"
        }`,
      );
      for (const f of r.flagged)
        say(`#${f.id} ${f.title}: ${f.flags.join(", ")}`);
    } catch (e) {
      say(
        `Quality check failed: ${e instanceof Error ? e.message : String(e)}`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function runProbe() {
    setBusy(true);
    try {
      setProbe(await probeHardcoverFn());
    } catch (e) {
      say(`Probe failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function reseed() {
    setBusy(true);
    setLog([]);
    try {
      for (let page = 0; page < RESEED_PAGES; page++) {
        const r = await reseedPageFn({ data: { page } });
        say(`Page ${page + 1}: ${r.fetched} fetched, ${r.upserted} stored`);
        if (r.done) break;
      }
      const f = await finalizeCatalogFn();
      say(`Finalized: ${f.pool} in pool of ${f.total} books`);
      say(
        `Genres: ${Object.entries(f.byGenre)
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `${k} ${v}`)
          .join(", ")}`,
      );
      await router.invalidate();
    } catch (e) {
      say(`Stopped: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page-wrap mx-auto max-w-xl space-y-4 px-4 pb-8 pt-5 sm:pt-10">
      <header className="text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]">
          Admin
        </p>
        <h1 className="display mt-1.5 text-[2rem] font-black leading-none text-[var(--text)]">
          Catalog
        </h1>
      </header>

      <Link
        to="/admin/demo"
        className="panel flex items-center gap-3 rounded-3xl p-4 no-underline"
      >
        <FlaskConical aria-hidden className="h-5 w-5 text-[var(--pink)]" />
        <span className="flex-1 text-sm font-semibold text-[var(--text)]">
          Demo mode
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
          Open →
        </span>
      </Link>

      <section className="panel rounded-3xl p-5">
        <dl className="grid grid-cols-2 gap-2 font-mono text-sm">
          <Stat k="Source" v={stats.source} />
          <Stat k="Books" v={stats.total} />
          <Stat k="In pool" v={stats.pool} />
          <Stat
            k={`Today (${stats.today})`}
            v={`${stats.todayMode}${stats.todayGenerated ? "" : " · not generated"}`}
          />
        </dl>
        {stats.genres.length > 0 && (
          <p className="mt-3 break-words text-xs text-[var(--text-dim)]">
            {stats.genres.map((g) => `${g.genre} ${g.n}`).join(" · ")}
          </p>
        )}
      </section>

      <section className="panel space-y-3 rounded-3xl p-5">
        <h2 className="display text-lg font-bold text-[var(--text)]">
          Starter sets
        </h2>
        <p className="text-sm text-[var(--text-dim)]">
          Writes the curated set lists (src/lib/sets/definitions.ts). Books
          missing from the catalog are looked up on Hardcover by title and added
          first.
        </p>
        <button
          disabled={busy}
          onClick={() => void runSync()}
          className="btn-primary w-full rounded-2xl px-5 text-sm"
        >
          {busy ? "Working…" : "Sync sets"}
        </button>
      </section>

      <section className="panel space-y-3 rounded-3xl p-5">
        <h2 className="display text-lg font-bold text-[var(--text)]">
          Book details
        </h2>
        <p className="text-sm text-[var(--text-dim)]">
          For the puzzle pool and the starter sets: series, missing
          descriptions, and English editions (a translated or original-script
          title, or a foreign edition's cover, is replaced by the most-read
          English edition's). Dry run lists the changes without writing.
        </p>
        <div className="grid grid-cols-3 gap-2">
          <button
            disabled={busy}
            onClick={() => void runQuality()}
            className="btn-secondary rounded-2xl px-3 text-sm"
          >
            Check
          </button>
          <button
            disabled={busy}
            onClick={() => void syncDetails(true)}
            className="btn-secondary rounded-2xl px-3 text-sm"
          >
            Dry run
          </button>
          <button
            disabled={busy}
            onClick={() => void syncDetails(false)}
            className="btn-primary rounded-2xl px-3 text-sm"
          >
            {busy ? "Working…" : "Sync"}
          </button>
        </div>
      </section>

      <section className="panel space-y-3 rounded-3xl p-5">
        <h2 className="display text-lg font-bold text-[var(--text)]">
          Hardcover
        </h2>
        <p className="text-sm text-[var(--text-dim)]">
          Probe reads one page and writes nothing. Reseed fetches up to 2,000 of
          the most-read books with 50+ ratings, then picks the puzzle pool.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            disabled={busy}
            onClick={() => void runProbe()}
            className="btn-secondary rounded-2xl px-5 text-sm"
          >
            Probe (read-only)
          </button>
          <button
            disabled={busy}
            onClick={() => void reseed()}
            className="btn-primary rounded-2xl px-5 text-sm"
          >
            {busy ? "Working…" : "Reseed catalog"}
          </button>
        </div>
        {probe && (
          <pre className="max-h-72 max-w-full overflow-auto whitespace-pre-wrap break-all rounded-2xl bg-[var(--surface-muted)] p-3 text-xs text-[var(--text)]">
            {JSON.stringify(probe, null, 2)}
          </pre>
        )}
        {log.length > 0 && (
          <ol className="space-y-1 break-words font-mono text-xs text-[var(--text-dim)]">
            {log.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}

function Stat({ k, v }: { k: string; v: string | number }) {
  return (
    <div className="min-w-0 rounded-2xl border border-[var(--line)] p-3">
      <dt className="truncate text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
        {k}
      </dt>
      <dd className="mt-1 break-words text-[var(--text)]">{v}</dd>
    </div>
  );
}
