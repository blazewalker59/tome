import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { DailyView, DemoParams } from "@/server/daily";
import type { WordMode } from "@/lib/puzzle/types";
import type { WordMoveResult } from "@/lib/puzzle/word";
import { Card } from "@/components/cards/Card";
import { ClueDeck } from "@/components/daily/ClueDeck";
import { DailyEnd } from "@/components/daily/DailyEnd";
import { Masthead } from "@/components/daily/Masthead";
import { useDailyGame } from "@/components/daily/useDailyGame";
import { wordShareText } from "@/lib/puzzle/play";

/**
 * Word modes: name the author (or title) from a stack of clue cards.
 *
 * The answer is one unbroken run of letter blanks: no word gaps, so "New
 * Moon" is 7 blanks and you type "newmoon". Every guess must be exactly that
 * many letters. A wrong guess is a miss: it unlocks the next clue card and
 * any letters it had in the right place stay lit. Six misses ends it.
 */

const HEADING: Record<WordMode, string> = {
  author: "Name the author",
  title: "Name the title",
};

const toLetters = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");

/** Tiles per row: one row when it fits, else fixed rows of 10 (never at word breaks). */
function columns(n: number): number {
  return n <= 10 ? n : 10;
}

export function WordGame({
  view,
  demo,
}: {
  view: DailyView;
  demo?: DemoParams;
}) {
  const word = view.word!;
  const mode = view.mode as WordMode;
  const game = useDailyGame(view, demo);
  const reduceMotion = useReducedMotion();
  const [guess, setGuess] = useState("");
  const [shake, setShake] = useState(0);
  const state = game.play?.word?.state;
  const mask = state?.mask ?? word.mask;
  const clues = game.play?.word?.clues ?? word.clues;
  const misses = state?.misses ?? 0;
  const over = game.status !== "playing";
  const typed = toLetters(guess);
  const results = (state?.results ?? []).filter((r) => !r.repeat);
  const endRef = useRef<HTMLDivElement>(null);
  const wasPlaying = useRef<boolean | null>(null);

  useEffect(() => {
    if (!game.hydrated) return;
    if (wasPlaying.current === null) wasPlaying.current = !over;
    if (over && wasPlaying.current) {
      endRef.current?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    }
    wasPlaying.current = !over;
  }, [over, game.hydrated, reduceMotion]);

  const alreadyTried = results.some((r) => r.letters === typed);
  const ready = typed.length === word.length && !alreadyTried && !game.pending;

  async function submit() {
    if (!ready) return;
    const res = await game.move({ solve: guess });
    setGuess("");
    const last = res?.word?.state.results.at(-1);
    if (last && !last.hit) setShake((n) => n + 1);
  }

  const share = state
    ? wordShareText({ number: view.number, mode, state })
    : "";
  const cols = columns(word.length);

  return (
    <div className="space-y-5 pb-[calc(var(--chrome-bottom)+1.5rem)]">
      <Masthead
        view={view}
        heading={HEADING[mode]}
        bigTarget={null}
        pips={Array.from({ length: word.maxMisses }, (_, i) =>
          i < misses ? "bg-[var(--danger)]" : "bg-[var(--track-bg)]",
        )}
        status={
          game.status === "playing"
            ? `${word.length} letters · ${word.maxMisses - misses} guesses left`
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
        className="mx-auto grid w-fit gap-1.5"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 2.1rem))` }}
        aria-label={`${word.length} letters: ${mask.map((c) => c ?? "blank").join(" ")}`}
      >
        {mask.map((known, i) => {
          const preview = !over && !known ? typed[i] : undefined;
          return (
            <span
              key={i}
              className={`grid aspect-[4/5] place-items-center rounded-lg border font-mono text-lg font-bold ${
                known
                  ? game.status === "lost"
                    ? "border-[var(--danger)] text-[var(--text)]"
                    : "border-[var(--accent)] bg-[rgba(198,255,61,0.12)] text-[var(--accent)]"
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

      <ClueDeck clues={clues} total={word.totalClues} over={over} />

      {results.length > 0 && (
        <ol className="space-y-1.5" aria-label="Your guesses">
          {results.map((r, i) => (
            <li key={i}>
              <GuessRow result={r} />
            </li>
          ))}
        </ol>
      )}

      {!over && game.hydrated && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="flex gap-2">
            <input
              value={guess}
              onChange={(e) => setGuess(e.target.value)}
              placeholder={
                mode === "author" ? "Type the name" : "Type the title"
              }
              aria-label="Your guess"
              className="input-field min-w-0 flex-1 rounded-2xl px-4"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
            <button
              type="submit"
              disabled={!ready}
              className="btn-primary rounded-2xl px-5 text-sm disabled:opacity-40"
            >
              Guess
            </button>
          </div>
          <p className="text-center font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
            {alreadyTried
              ? "You've tried that one"
              : `${typed.length} / ${word.length} letters · spaces don't count`}
          </p>
          {game.error && (
            <p className="text-center text-sm text-[var(--danger)]">
              {game.error}
            </p>
          )}
        </form>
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

function GuessRow({ result }: { result: WordMoveResult }) {
  return (
    <div
      className="flex items-center justify-center gap-[3px]"
      aria-label={`${result.letters}: ${result.hit ? "correct" : `${result.matches.filter(Boolean).length} letters in place`}`}
    >
      {[...result.letters].map((ch, i) => (
        <span
          key={i}
          className={`grid h-6 w-5 place-items-center rounded font-mono text-[11px] font-bold ${
            result.hit || result.matches[i]
              ? "bg-[var(--rarity-uncommon)] text-[var(--bg)]"
              : "bg-[var(--surface-muted)] text-[var(--text-faint)]"
          }`}
        >
          {ch}
        </span>
      ))}
    </div>
  );
}
