import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import { Package, Play } from "lucide-react";
import type { DailyView } from "@/server/daily";
import { prettyDate } from "@/components/daily/Masthead";
import { introFor } from "@/lib/puzzle/intro";

/**
 * Today's front door. Seven different games rotate through the week, so the
 * first thing you see is what today's is and how it works, then one big
 * button into the board.
 */
export function DailyIntro({
  view,
  continuing,
  onPlay,
}: {
  view: DailyView;
  continuing: boolean;
  onPlay: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const copy = introFor(view.mode, {
    targetCents: view.trio?.targetCents ?? null,
    maxGuesses: view.trio?.maxGuesses ?? 4,
    maxMisses: view.word?.maxMisses ?? 6,
    letters: view.word?.length ?? 0,
  });
  return (
    <motion.section
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="mx-auto flex min-h-[calc(100dvh-var(--header-h,68px)-var(--chrome-bottom)-2rem)] max-w-md flex-col items-center justify-center text-center"
      aria-label="Today's puzzle"
    >
      {view.demo && (
        <p className="mb-3 inline-flex rounded-full border border-[var(--pink)] bg-[rgba(255,138,216,0.12)] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--pink)]">
          Demo · not your real daily
        </p>
      )}
      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]">
        No. {view.number} · {prettyDate(view.date)}
      </p>
      <h1 className="display text-holo mt-2 text-[2.6rem] font-black leading-none sm:text-6xl">
        {view.label}
      </h1>

      <div className="panel mt-6 w-full rounded-3xl p-5">
        <p className="text-[17px] leading-snug text-[var(--text)]">
          {copy.rule}
        </p>
        <p className="mt-4 rounded-xl bg-[var(--surface-muted)] px-3 py-2 font-mono text-[13px] tracking-wide text-[var(--accent)]">
          {copy.example}
        </p>
        <p className="mt-4 text-[13px] leading-snug text-[var(--text-dim)]">
          {copy.turns}
        </p>
      </div>

      <p className="mt-4 inline-flex items-center gap-2 text-[13px] text-[var(--text-dim)]">
        <Package aria-hidden className="h-4 w-4 text-[var(--accent)]" />
        {view.signedIn ? (
          "Finish, win or lose, for a free pack."
        ) : (
          <span>
            <Link
              to="/sign-in"
              search={{ redirect: "/" }}
              className="text-[var(--text)]"
            >
              Sign in
            </Link>{" "}
            to earn a pack for finishing.
          </span>
        )}
      </p>

      <button
        type="button"
        onClick={onPlay}
        autoFocus
        className="btn-primary mt-6 w-full max-w-[280px] rounded-2xl text-lg"
      >
        <Play aria-hidden className="h-5 w-5" />
        {continuing ? "Continue" : "Play"}
      </button>
    </motion.section>
  );
}
