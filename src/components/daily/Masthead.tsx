import type { DailyView } from "@/server/daily";
import { formatCents } from "@/lib/puzzle/play";

export function prettyDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function Masthead({
  view,
  heading,
  bigTarget,
  pips,
  status,
}: {
  view: DailyView;
  heading: string;
  bigTarget: number | null;
  pips: Array<string>;
  status: string;
}) {
  return (
    <header className="rise-in text-center">
      {view.demo && (
        <p className="mx-auto mb-3 inline-flex rounded-full border border-[var(--pink)] bg-[rgba(255,138,216,0.12)] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--pink)]">
          Demo mode · not your real daily
        </p>
      )}
      <p className="eyebrow">
        Tome Daily · #{view.number} · {prettyDate(view.date)} · {view.label}
      </p>
      <h1 className="display mt-3 text-[1.35rem] font-bold leading-tight text-[var(--text)] sm:text-3xl">
        {heading}
      </h1>
      {bigTarget !== null && (
        <p
          className="display text-holo mt-1 text-[4.25rem] font-black leading-none sm:text-8xl"
          aria-label={`target average ${formatCents(bigTarget)} stars`}
        >
          ★{formatCents(bigTarget)}
        </p>
      )}
      <div
        className="mt-4 flex items-center justify-center gap-1.5"
        aria-hidden
      >
        {pips.map((tone, i) => (
          <span key={i} className={`h-2 w-8 rounded-full ${tone}`} />
        ))}
      </div>
      <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
        {status}
      </p>
    </header>
  );
}
