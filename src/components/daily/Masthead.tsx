import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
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

/**
 * The top of every daily board, identical in shape across all seven modes:
 * number + date, the mode's name, one line of instruction, the guess pips,
 * and a status line (with an optional accessory such as the hints chip).
 */
export function Masthead({
  view,
  instruction,
  bigTarget,
  pips,
  status,
  accessory,
  onBack,
}: {
  view: DailyView;
  instruction: string;
  bigTarget: number | null;
  pips: Array<string>;
  status: string;
  accessory?: ReactNode;
  /** While playing: back to today's intro card (progress is kept). */
  onBack?: () => void;
}) {
  return (
    <header className="rise-in relative text-center">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to today's intro"
          className="absolute left-0 top-0 grid h-9 w-9 place-items-center rounded-full border border-[var(--line)] bg-[var(--panel)] text-[var(--text-dim)]"
        >
          <ChevronLeft aria-hidden className="h-4 w-4" />
        </button>
      )}
      {view.demo && (
        <p className="mx-auto mb-2 inline-flex rounded-full border border-[var(--pink)] bg-[rgba(255,138,216,0.12)] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--pink)]">
          Demo · not your real daily
        </p>
      )}
      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]">
        No. {view.number} · {prettyDate(view.date)}
      </p>
      <h1 className="display text-holo mt-1.5 text-[2rem] font-black leading-none sm:text-5xl">
        {view.label}
      </h1>
      <p className="mx-auto mt-2 max-w-[22rem] text-[15px] leading-snug text-[var(--text)]">
        {instruction}
      </p>
      {bigTarget !== null && (
        <p
          className="display mt-1 text-[3.25rem] font-black leading-none text-[var(--text)] sm:text-7xl"
          aria-label={`target ${formatCents(bigTarget)} stars`}
        >
          ★{formatCents(bigTarget)}
        </p>
      )}
      <div
        className="mt-3 flex items-center justify-center gap-1.5"
        aria-hidden
      >
        {pips.map((tone, i) => (
          <span key={i} className={`h-1.5 w-7 rounded-full ${tone}`} />
        ))}
      </div>
      <div className="mt-2 flex items-center justify-center gap-2">
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
          {status}
        </p>
        {accessory}
      </div>
    </header>
  );
}
