import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { DailyView, DemoParams } from "@/server/daily";
import type { WordMode } from "@/lib/puzzle/types";
import type { WordMoveResult } from "@/lib/puzzle/word";
import { Card } from "@/components/cards/Card";
import { ClueDeck } from "@/components/daily/ClueDeck";
import { DailyEnd } from "@/components/daily/DailyEnd";
import { LetterKeyboard } from "@/components/daily/LetterKeyboard";
import { Masthead } from "@/components/daily/Masthead";
import { useDailyGame } from "@/components/daily/useDailyGame";
import { useImmersive } from "@/lib/ui/immersive";
import { wordShareText } from "@/lib/puzzle/play";
import { letterStates } from "@/lib/puzzle/word";
import { useHighContrast } from "@/lib/ui/contrast";

/**
 * Word modes: name the author (or title) from a stack of clue cards.
 *
 * The answer is one unbroken run of letter blanks: no word gaps, so "New
 * Moon" is 7 blanks and you type "newmoon". Every guess must be exactly that
 * many letters. A wrong guess is a miss: it unlocks the next clue card and
 * any letters it had in the right place stay lit. Six misses ends it.
 *
 * Typing goes through our own docked keyboard, never a text field, so the
 * phone keyboard never opens and nothing on the page moves while you guess.
 */

const INSTRUCTION: Record<WordMode, string> = {
  author: "Who wrote these? Spaces don't count.",
  title: "Which book is this? Spaces don't count.",
};

/**
 * Tiles per row: one row when it fits (≤ 10), else the fewest rows of
 * ≤ 10, balanced (11 → 6 + 5, 19 → 10 + 9) and centred. Rows break by
 * count, never at word boundaries, so the layout gives nothing away.
 */
function columns(n: number): number {
  const rows = Math.ceil(n / 10);
  return Math.ceil(n / rows);
}

export function WordGame({
  view,
  demo,
  onBack,
  startAtEnd = false,
}: {
  view: DailyView;
  demo?: DemoParams;
  /** Shown while playing: back to the intro card. */
  onBack?: () => void;
  /** Opened on an already-finished game: scroll to the result. */
  startAtEnd?: boolean;
}) {
  const word = view.word!;
  const mode = view.mode as WordMode;
  const game = useDailyGame(view, demo);
  const [highContrast, setHighContrast] = useHighContrast();
  useImmersive(game.hydrated && game.status === "playing");
  const reduceMotion = useReducedMotion();
  /** Letters typed so far for the next guess (on-screen or physical keys). */
  const [typed, setTyped] = useState("");
  const [shake, setShake] = useState(0);
  const state = game.play?.word?.state;
  const mask = state?.mask ?? word.mask;
  const clues = game.play?.word?.clues ?? word.clues;
  const misses = state?.misses ?? 0;
  const over = game.status !== "playing";
  const results = (state?.results ?? []).filter((r) => !r.repeat);
  const endRef = useRef<HTMLDivElement>(null);
  const wasPlaying = useRef<boolean | null>(null);

  useEffect(() => {
    if (!game.hydrated) return;
    if (wasPlaying.current === null) wasPlaying.current = !over || startAtEnd;
    if (over && wasPlaying.current) {
      endRef.current?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    }
    wasPlaying.current = !over;
  }, [over, game.hydrated, reduceMotion, startAtEnd]);

  const alreadyTried = results.some((r) => r.letters === typed);
  const ready = typed.length === word.length && !alreadyTried && !game.pending;

  const onLetter = useCallback(
    (l: string) => setTyped((t) => (t.length < word.length ? t + l : t)),
    [word.length],
  );
  const onBackspace = useCallback(() => setTyped((t) => t.slice(0, -1)), []);

  async function submit() {
    if (!ready) return;
    const res = await game.move({ solve: typed });
    setTyped("");
    const last = res?.word?.state.results.at(-1);
    if (last && !last.hit) setShake((n) => n + 1);
  }

  const share = state
    ? wordShareText({ number: view.number, mode, state, highContrast })
    : "";
  const keyStates = letterStates(results);
  const guesses = results.filter((r) => !r.repeat);
  const cols = columns(word.length);

  return (
    <div
      data-contrast={highContrast ? "high" : undefined}
      className={`space-y-4 ${over ? "pb-6" : "pb-[calc(13.5rem+env(safe-area-inset-bottom))]"}`}
    >
      <Masthead
        view={view}
        onBack={game.status === "playing" ? onBack : undefined}
        instruction={INSTRUCTION[mode]}
        bigTarget={null}
        pips={Array.from({ length: word.maxMisses }, (_, i) =>
          i < misses ? "bg-[var(--danger)]" : "bg-[var(--track-bg)]",
        )}
        status={
          game.status === "playing"
            ? `${word.maxMisses - misses} of ${word.maxMisses} guesses left`
            : game.status === "won"
              ? "Solved"
              : "Out of guesses"
        }
      />

      <motion.div
        key={shake}
        animate={
          reduceMotion || shake === 0 ? undefined : { x: [0, -8, 8, -5, 5, 0] }
        }
        transition={{ duration: 0.36 }}
        className="mx-auto flex flex-wrap justify-center gap-1"
        style={{ maxWidth: `calc(${cols} * 2.1rem + ${cols - 1} * 0.25rem)` }}
        data-cols={cols}
        aria-label={`${word.length} letters: ${mask.map((c) => c ?? "blank").join(" ")}`}
      >
        {mask.map((known, i) => {
          const preview = !over && !known ? typed[i] : undefined;
          return (
            <span
              key={i}
              style={{
                width: `calc((100% - ${cols - 1} * 0.25rem) / ${cols})`,
              }}
              className={`grid aspect-square place-items-center rounded-lg border font-mono text-lg font-bold ${
                known
                  ? game.status === "lost"
                    ? "border-[var(--danger)] text-[var(--text)]"
                    : "mark-correct"
                  : preview
                    ? "border-[var(--line-strong)] bg-[var(--panel)] text-[var(--text-dim)]"
                    : "border-[var(--line-strong)] bg-[var(--surface-muted)]"
              }`}
            >
              {known ?? preview ?? ""}
            </span>
          );
        })}
      </motion.div>

      {!over && game.hydrated && (
        <p
          className="text-center font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]"
          aria-live="polite"
        >
          {game.error ??
            (alreadyTried
              ? "You've tried that one"
              : typed.length === word.length
                ? "Press ⏎ to guess"
                : `${typed.length} / ${word.length} letters`)}
        </p>
      )}

      {guesses.length > 0 && (
        <section aria-label="Your guesses" className="space-y-1.5">
          <ol className="space-y-1">
            {guesses.map((r, i) => (
              <li key={i}>
                <GuessRow result={r} cols={cols} />
              </li>
            ))}
          </ol>
          <div className="flex justify-center">
            <button
              type="button"
              aria-pressed={highContrast}
              onClick={() => setHighContrast(!highContrast)}
              className="min-h-[32px] rounded-full px-3 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]"
            >
              <span className="mark-correct mr-1 inline-block h-2 w-2 rounded-sm align-middle" />
              <span className="mark-present mr-1.5 inline-block h-2 w-2 rounded-sm align-middle" />
              {highContrast ? "High contrast on" : "High contrast"}
            </button>
          </div>
        </section>
      )}

      <ClueDeck clues={clues} total={word.totalClues} over={over} />

      {!over && game.hydrated && (
        <>
          <LetterKeyboard
            onLetter={onLetter}
            onBackspace={onBackspace}
            onEnter={() => void submit()}
            canEnter={ready}
            disabled={game.pending}
            states={keyStates}
          />
        </>
      )}

      <div ref={endRef} className="scroll-mt-24" />
      {over && (
        <DailyEnd
          view={view}
          demo={demo}
          won={game.status === "won"}
          title={
            game.status === "won"
              ? misses === 0
                ? "First guess!"
                : `Solved with ${misses} miss${misses === 1 ? "" : "es"}`
              : `It was ${game.reveal?.word?.answer ?? "…"}`
          }
          share={share}
          reveal={game.reveal}
          keepBooks={(game.reveal?.word?.books ?? []).map((b) => ({
            id: b.id,
            title: b.title,
            coverUrl: b.coverUrl,
          }))}
          onReplay={demo ? game.reset : undefined}
        >
          {game.reveal?.word && (
            <>
              <p className="display mt-3 text-xl font-bold text-[var(--text)]">
                {game.reveal.word.answer}
              </p>
              <ul className="mt-4 grid grid-cols-3 gap-2">
                {game.reveal.word.books.slice(0, 6).map((c) => (
                  <li key={c.id}>
                    <Card card={c} interactive={false} className="w-full" />
                  </li>
                ))}
              </ul>
            </>
          )}
        </DailyEnd>
      )}
    </div>
  );
}

const MARK_LABEL = {
  correct: "in place",
  present: "elsewhere",
  absent: "not in it",
} as const;

/** One guess, Wordle-style: green in place, yellow elsewhere, grey absent. */
function GuessRow({ result, cols }: { result: WordMoveResult; cols: number }) {
  const marks =
    result.marks ?? result.matches.map((m) => (m ? "correct" : "absent"));
  const n = result.letters.length;
  return (
    <div
      className="mx-auto flex flex-wrap justify-center gap-[3px]"
      style={{ maxWidth: `calc(${cols} * 1.6rem + ${cols - 1} * 3px)` }}
      aria-label={`${result.letters}: ${
        result.hit
          ? "solved"
          : [...result.letters]
              .map((ch, i) => `${ch} ${MARK_LABEL[marks[i]!]}`)
              .join(", ")
      }`}
    >
      {[...result.letters].map((ch, i) => (
        <span
          key={i}
          aria-hidden
          style={{
            width: `calc((100% - ${Math.min(cols, n) - 1} * 3px) / ${Math.min(cols, n)})`,
          }}
          className={`mark-${marks[i]} grid aspect-[5/6] place-items-center rounded-[5px] border font-mono text-[12px] font-bold`}
        >
          {ch}
        </span>
      ))}
    </div>
  );
}
