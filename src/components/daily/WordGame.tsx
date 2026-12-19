import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Lock } from "lucide-react";
import type { DailyView, DemoParams } from "@/server/daily";
import type { WordClue, WordMode } from "@/lib/puzzle/types";
import { Card } from "@/components/cards/Card";
import { DailyEnd } from "@/components/daily/DailyEnd";
import { Masthead } from "@/components/daily/Masthead";
import { useDailyGame } from "@/components/daily/useDailyGame";
import { wordShareText } from "@/lib/puzzle/play";

/**
 * Word modes: guess the hidden author (or title) letter by letter. A wrong
 * letter or a wrong solve is a miss and unlocks the next clue; six misses
 * and the shelf wins.
 */

const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

const HEADING: Record<WordMode, string> = {
  author: "Name the author",
  title: "Name the title",
};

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
  const [solve, setSolve] = useState("");
  const [shake, setShake] = useState(0);
  const state = game.play?.word?.state;
  const mask = state?.mask ?? word.mask;
  const clues = game.play?.word?.clues ?? word.clues;
  const misses = state?.misses ?? 0;
  const over = game.status !== "playing";
  const hits = new Set(
    state?.results
      .filter((r) => r.hit && "letter" in r.move)
      .map((r) => ("letter" in r.move ? r.move.letter : "")),
  );
  const guessed = new Set(state?.guessed ?? []);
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

  async function guessLetter(letter: string) {
    if (over || guessed.has(letter)) return;
    const res = await game.move({ letter });
    const last = res?.word?.state.results.at(-1);
    if (last && !last.hit) setShake((n) => n + 1);
  }

  async function submitSolve() {
    const text = solve.trim();
    if (!text || over) return;
    const res = await game.move({ solve: text });
    setSolve("");
    const last = res?.word?.state.results.at(-1);
    if (last && !last.hit) setShake((n) => n + 1);
  }

  // Physical keyboards work too.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toUpperCase();
      if (/^[A-Z]$/.test(k)) void guessLetter(k);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const share = state
    ? wordShareText({ number: view.number, mode, state })
    : "";
  const words = splitWords(mask);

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
            ? `${word.maxMisses - misses} misses left · ${word.length} characters`
            : game.status === "won"
              ? "Solved"
              : "Out of misses"
        }
      />

      <motion.div
        key={shake}
        animate={
          reduceMotion || shake === 0 ? undefined : { x: [0, -8, 8, -5, 5, 0] }
        }
        transition={{ duration: 0.36 }}
        className="flex flex-wrap justify-center gap-x-4 gap-y-2"
        aria-label={`Answer: ${mask.map((c) => c ?? "blank").join(" ")}`}
      >
        {words.map((w, wi) => (
          <div key={wi} className="flex gap-1">
            {w.map((c, ci) => (
              <LetterTile
                key={ci}
                char={c}
                won={game.status === "won"}
                lost={game.status === "lost"}
              />
            ))}
          </div>
        ))}
      </motion.div>

      <section aria-label="Clues" className="space-y-2">
        <AnimatePresence initial={false}>
          {clues.map((c, i) => (
            <motion.div
              key={i}
              initial={reduceMotion ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              className="panel flex gap-3 rounded-2xl px-4 py-3 text-left"
            >
              <ClueLine clue={c} />
            </motion.div>
          ))}
        </AnimatePresence>
        {!over &&
          Array.from(
            { length: Math.max(0, word.totalClues - clues.length) },
            (_, i) => (
              <div
                key={`locked-${i}`}
                className="flex items-center gap-2 rounded-2xl border border-dashed border-[var(--line)] px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]"
              >
                <Lock aria-hidden className="h-3 w-3" />
                Clue {clues.length + i + 1} unlocks after a miss
              </div>
            ),
          )}
      </section>

      {!over && game.hydrated && (
        <section aria-label="Guess" className="space-y-3">
          <div className="space-y-1.5">
            {ROWS.map((row) => (
              <div key={row} className="flex justify-center gap-1">
                {[...row].map((l) => {
                  const used = guessed.has(l);
                  const hit = hits.has(l);
                  return (
                    <button
                      key={l}
                      type="button"
                      disabled={used || game.pending}
                      onClick={() => void guessLetter(l)}
                      aria-label={`Guess ${l}${used ? (hit ? ", in the name" : ", not in the name") : ""}`}
                      className={`h-11 w-[8.6vw] max-w-9 rounded-lg font-mono text-sm font-bold transition ${
                        used
                          ? hit
                            ? "bg-[var(--rarity-uncommon)] text-[var(--bg)]"
                            : "bg-[var(--danger-soft)] text-[var(--danger)] line-through"
                          : "border border-[var(--line-strong)] bg-[var(--panel)] text-[var(--text)] active:scale-95"
                      }`}
                    >
                      {l}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submitSolve();
            }}
          >
            <input
              value={solve}
              onChange={(e) => setSolve(e.target.value)}
              placeholder={
                mode === "author"
                  ? "Solve: the full name"
                  : "Solve: the full title"
              }
              aria-label="Solve the whole answer"
              className="input-field min-w-0 flex-1 rounded-2xl px-4"
              autoComplete="off"
            />
            <button
              type="submit"
              disabled={!solve.trim() || game.pending}
              className="btn-primary rounded-2xl px-5 text-sm disabled:opacity-40"
            >
              Solve
            </button>
          </form>
          <p className="text-center text-xs text-[var(--text-dim)]">
            A wrong solve costs a miss, same as a wrong letter.
          </p>
          {game.error && (
            <p className="text-center text-sm text-[var(--danger)]">
              {game.error}
            </p>
          )}
        </section>
      )}

      <div ref={endRef} className="scroll-mt-24" />
      {over && (
        <DailyEnd
          view={view}
          demo={demo}
          won={game.status === "won"}
          title={
            game.status === "won"
              ? `Solved with ${misses} miss${misses === 1 ? "" : "es"}`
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

function ClueLine({ clue }: { clue: WordClue }) {
  return (
    <>
      <span className="w-16 shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--kicker)]">
        {clue.label}
      </span>
      <span className="text-sm leading-snug text-[var(--text)]">
        {clue.text}
      </span>
    </>
  );
}

/** Split the mask into words at spaces, keeping punctuation in place. */
function splitWords(mask: Array<string | null>): Array<Array<string | null>> {
  const out: Array<Array<string | null>> = [[]];
  for (const c of mask) {
    if (c === " ") out.push([]);
    else out[out.length - 1]!.push(c);
  }
  return out.filter((w) => w.length > 0);
}

function LetterTile({
  char,
  won,
  lost,
}: {
  char: string | null;
  won: boolean;
  lost: boolean;
}) {
  const isLetter = char !== null && /\p{L}/u.test(char);
  if (char !== null && !isLetter) {
    return (
      <span className="grid h-11 w-4 place-items-end pb-1 font-mono text-lg text-[var(--text-dim)]">
        {char}
      </span>
    );
  }
  return (
    <span
      className={`grid h-11 w-8 place-items-center rounded-lg border font-mono text-lg font-bold ${
        char === null
          ? "border-[var(--line-strong)] bg-[var(--surface-muted)]"
          : won
            ? "border-[var(--accent)] bg-[rgba(198,255,61,0.12)] text-[var(--accent)]"
            : lost
              ? "border-[var(--danger)] text-[var(--text)]"
              : "border-[var(--line-strong)] bg-[var(--panel)] text-[var(--text)]"
      }`}
    >
      {char?.toUpperCase() ?? ""}
    </span>
  );
}
