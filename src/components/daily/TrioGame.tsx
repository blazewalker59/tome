import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, ChevronLeft, Lightbulb, X } from "lucide-react";
import type { BoardBook, DailyView, DemoParams } from "@/server/daily";
import type { TrioResult } from "@/lib/puzzle/play";
import type { TrioMode } from "@/lib/puzzle/types";
import { CoverImage } from "@/components/CoverImage";
import { Sheet } from "@/components/Sheet";
import { DailyEnd } from "@/components/daily/DailyEnd";
import { Masthead, prettyDate } from "@/components/daily/Masthead";
import { BoardCarousel, Scrubber } from "@/components/daily/BoardCarousel";
import { useDailyGame } from "@/components/daily/useDailyGame";
import { useImmersive } from "@/lib/ui/immersive";
import { bandFor, formatCents, trioShareText } from "@/lib/puzzle/play";
import { formatSeries } from "@/lib/catalog/series";
import { formatGenre, joinMeta } from "@/lib/cards/style";
import {
  carryOver,
  restoreSelection,
  ruledOut,
  trioKey,
} from "@/lib/puzzle/selection";

/**
 * Rating modes (highest · lowest · middle · closest · exact): 15 books,
 * hidden Hardcover averages, find the one trio in four guesses.
 */

export function instruction(
  mode: TrioMode,
  targetCents: number | null,
): string {
  switch (mode) {
    case "highest":
      return "Find the three highest-rated books.";
    case "lowest":
      return "Find the three lowest-rated books.";
    case "middle":
      return "Find the three ranked 7th, 8th and 9th of 15.";
    case "closest":
      return `Find the three rated closest to ★${formatCents(targetCents ?? 0)}.`;
    case "exact":
      return "Find the three books whose ratings average";
  }
}

const BAND_STYLE = {
  exact: "border-[var(--good)] text-[var(--good)] bg-[var(--good-soft)]",
  close: "border-[var(--gold)] text-[var(--gold)] bg-[var(--gold-soft)]",
  near: "border-[var(--hot)] text-[var(--hot)] bg-[var(--hot-soft)]",
  far: "border-[color:var(--danger)] text-[var(--danger)] bg-[var(--danger-soft)]",
} as const;

function pipTone(r: TrioResult): string {
  if (r.solved) return "bg-[var(--good)]";
  if (r.correct !== null) {
    return r.correct === 2
      ? "bg-[var(--gold)]"
      : r.correct === 1
        ? "bg-[var(--hot)]"
        : "bg-[var(--danger)]";
  }
  const b = bandFor(r.deltaCents ?? 99);
  return b === "close"
    ? "bg-[var(--gold)]"
    : b === "near"
      ? "bg-[var(--hot)]"
      : "bg-[var(--danger)]";
}

export function TrioGame({
  view,
  demo,
  onBack,
}: {
  view: DailyView;
  demo?: DemoParams;
  /** Shown while playing: back to the intro card. */
  onBack?: () => void;
  /** Kept for the route's API; the finished game opens on its result. */
  startAtEnd?: boolean;
}) {
  const board = view.trio!;
  const mode = view.mode as TrioMode;
  const game = useDailyGame(view, demo);
  const playing = game.status === "playing";
  useImmersive(game.hydrated && playing);
  const [shake, setShake] = useState(0);
  const [nudge, setNudge] = useState(false);
  const [info, setInfo] = useState<number | null>(null);
  const reduceMotion = useReducedMotion();
  const results = useMemo(() => game.play?.trio ?? [], [game.play]);
  // The selection lives in the saved game: it survives reloads, and after
  // each guess it's whatever that guess carries over (see selection.ts).
  const selected = useMemo(
    () =>
      restoreSelection(
        game.draft,
        results,
        board.books.map((b) => b.id),
      ),
    [game.draft, results, board.books],
  );
  // Taps read the newest selection, even two in one frame.
  const latest = useRef(selected);
  latest.current = selected;
  const setDraft = game.setDraft;
  const setSelected = useCallback(
    (next: Array<number>) => {
      latest.current = next;
      setDraft(next);
    },
    [setDraft],
  );
  const over = !playing;
  const byId = useMemo(
    () => new Map(board.books.map((b) => [b.id, b])),
    [board.books],
  );
  const [index, setIndex] = useState(0);

  // Open on the first carried-over pick, if any.
  const placed = useRef(false);
  useEffect(() => {
    if (!game.hydrated || placed.current) return;
    placed.current = true;
    const first = board.books.findIndex((b) => b.id === selected[0]);
    if (first > 0) setIndex(first);
  }, [game.hydrated, board.books, selected]);

  // The finished game is a normal page: start it at the top.
  const wasPlaying = useRef(playing);
  useEffect(() => {
    if (wasPlaying.current && over) window.scrollTo({ top: 0 });
    wasPlaying.current = playing;
  }, [over, playing]);

  // While playing, the board owns the screen: no page scroll behind it.
  useEffect(() => {
    if (over) return;
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = prev;
    };
  }, [over]);

  const knowledge = useMemo(() => {
    const known = new Map<number, boolean>();
    if (game.hints)
      for (const r of results)
        r.ids.forEach((id, i) => r.inAnswer && known.set(id, r.inAnswer[i]!));
    // "0 of 3 right" rules all three out, hints or not.
    for (const id of ruledOut(results)) known.set(id, false);
    return known;
  }, [results, game.hints]);

  const picks = useMemo(
    () => new Map(selected.map((id, i) => [id, i])),
    [selected],
  );

  const alreadyGuessed = useMemo(() => {
    if (selected.length !== 3) return false;
    const k = trioKey(selected);
    return results.some((r) => trioKey(r.ids) === k);
  }, [selected, results]);

  const toggle = useCallback(
    (id: number) => {
      if (over || game.pending) return;
      setNudge(false);
      const now = latest.current;
      if (now.includes(id)) setSelected(now.filter((x) => x !== id));
      else if (now.length < 3) setSelected([...now, id]);
      else {
        // Full: say how to swap instead of silently ignoring the tap.
        setNudge(true);
        setShake((n) => n + 1);
      }
    },
    [over, game.pending, setSelected],
  );

  const jumpTo = useCallback(
    (id: number) => {
      const i = board.books.findIndex((b) => b.id === id);
      if (i >= 0) setIndex(i);
    },
    [board.books],
  );

  async function submit() {
    if (selected.length !== 3 || alreadyGuessed) return;
    setNudge(false);
    const res = await game.move(selected, (play) => carryOver(play.trio ?? []));
    if (!res) return;
    const last = res.trio?.at(-1);
    if (last && !last.solved) setShake((n) => n + 1);
  }

  const share = trioShareText({
    number: view.number,
    mode,
    targetCents: board.targetCents,
    results,
    hints: game.hints,
  });
  const pips = Array.from({ length: board.maxGuesses }, (_, i) =>
    results[i] ? pipTone(results[i]) : "bg-[var(--track-bg)]",
  );
  const focused = board.books[index];

  const sheet = (
    <BookSheet
      book={info === null ? undefined : byId.get(info)}
      selectedIndex={info === null ? -1 : selected.indexOf(info)}
      full={selected.length >= 3}
      over={over}
      known={info === null ? undefined : knowledge.get(info)}
      onToggle={() => {
        if (info !== null) toggle(info);
        setInfo(null);
      }}
      onClose={() => setInfo(null)}
    />
  );

  if (over) {
    return (
      <div className="space-y-5 pb-6">
        <Masthead
          view={view}
          instruction={instruction(mode, board.targetCents)}
          bigTarget={mode === "exact" ? board.targetCents : null}
          pips={pips}
          status={game.status === "won" ? "Solved" : "Out of guesses"}
          accessory={<HintChip hints={game.hints} locked onChange={() => {}} />}
        />
        {results.length > 0 && (
          <ol className="space-y-2" aria-label="Your guesses">
            {results.map((r, i) => (
              <li key={r.ids.join("|")}>
                <GuessRow index={i} result={r} byId={byId} hints={game.hints} />
              </li>
            ))}
          </ol>
        )}
        <DailyEnd
          view={view}
          demo={demo}
          won={game.status === "won"}
          title={
            game.status === "won"
              ? `Solved in ${results.length}/${board.maxGuesses}`
              : "Here's the trio"
          }
          share={share}
          reveal={game.reveal}
          keepBooks={board.books}
          onReplay={demo ? game.reset : undefined}
        >
          {game.reveal?.trio && (
            <AnswerTrio
              mode={mode}
              board={board}
              reveal={game.reveal.trio}
              byId={byId}
            />
          )}
        </DailyEnd>
        {game.reveal?.trio && (
          <RankedBoard
            books={board.books}
            reveal={game.reveal.trio}
            guessed={new Set(results.flatMap((r) => r.ids))}
            onInfo={setInfo}
          />
        )}
        {game.error && (
          <p className="text-center text-sm text-[var(--danger)]">
            {game.error}
          </p>
        )}
        {sheet}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-30 flex flex-col bg-[var(--bg)] px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2"
      style={{ top: "var(--header-h, 64px)" }}
    >
      <PlayHeader
        view={view}
        mode={mode}
        targetCents={board.targetCents}
        pips={pips}
        left={board.maxGuesses - results.length}
        hints={
          <HintChip
            hints={game.hints}
            locked={results.length > 0}
            onChange={(h) => game.setHints(h)}
          />
        }
        onBack={onBack}
      />
      {results.length > 0 && (
        <ol
          aria-label="Your guesses"
          className="-mx-3 mt-2 flex shrink-0 gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none]"
        >
          <AnimatePresence initial={false}>
            {results.map((r, i) => (
              <motion.li
                key={r.ids.join("|")}
                className="shrink-0"
                initial={reduceMotion ? false : { opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <GuessChip
                  index={i}
                  result={r}
                  byId={byId}
                  hints={game.hints}
                  onJump={jumpTo}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}
      {/* Full-bleed: neighbours peek from the screen edges, not the padding. */}
      <section
        aria-label="Board"
        className="relative -mx-3 mt-2 min-h-0 flex-1"
      >
        {game.hydrated && (
          <BoardCarousel
            books={board.books}
            index={index}
            onIndex={setIndex}
            picks={picks}
            known={knowledge}
            disabled={over || game.pending}
            onToggle={toggle}
            onInfo={setInfo}
          />
        )}
      </section>
      <p className="sr-only" aria-live="polite">
        {focused
          ? `Book ${index + 1} of ${board.books.length}: ${focused.title} by ${focused.authors[0] ?? "unknown"}${picks.has(focused.id) ? `, pick ${picks.get(focused.id)! + 1}` : ""}`
          : ""}
      </p>
      <div className="mt-1 shrink-0">
        <Scrubber
          books={board.books}
          index={index}
          picks={picks}
          known={knowledge}
          onJump={setIndex}
        />
      </div>
      {game.hydrated && (
        <Tray
          selected={selected.map((id) => byId.get(id)!)}
          pending={game.pending}
          alreadyGuessed={alreadyGuessed}
          nudge={nudge}
          error={game.error}
          guessesLeft={board.maxGuesses - results.length}
          shake={shake}
          onJump={jumpTo}
          onClear={() => {
            setNudge(false);
            setSelected([]);
          }}
          onSubmit={submit}
        />
      )}
      {sheet}
    </div>
  );
}

/** The play screen's top: compact, so the deck gets the room. */
function PlayHeader({
  view,
  mode,
  targetCents,
  pips,
  left,
  hints,
  onBack,
}: {
  view: DailyView;
  mode: TrioMode;
  targetCents: number | null;
  pips: Array<string>;
  left: number;
  hints: React.ReactNode;
  onBack?: () => void;
}) {
  return (
    <header className="shrink-0">
      <div className="flex items-center gap-2">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to today's intro"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[var(--line)] bg-[var(--panel)] text-[var(--text-dim)]"
          >
            <ChevronLeft aria-hidden className="h-4 w-4" />
          </button>
        ) : (
          <span className="w-9" />
        )}
        <div className="min-w-0 flex-1 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-dim)]">
            {view.demo ? (
              <span className="text-[var(--pink)]">Demo · </span>
            ) : null}
            No. {view.number} · {prettyDate(view.date)}
          </p>
          <h1 className="display text-holo text-[1.6rem] font-black leading-none">
            {view.label}
          </h1>
        </div>
        <span className="flex w-9 justify-end" />
      </div>
      <p className="mx-auto mt-1.5 max-w-[24rem] text-center text-[14px] leading-snug text-[var(--text)]">
        {instruction(mode, targetCents)}
        {mode === "exact" && targetCents !== null && (
          <span className="display ml-1.5 text-lg font-black text-[var(--accent)]">
            ★{formatCents(targetCents)}
          </span>
        )}
      </p>
      <div className="mt-1.5 flex items-center justify-center gap-2.5">
        <span className="flex gap-1" aria-hidden>
          {pips.map((tone, i) => (
            <span key={i} className={`h-1.5 w-5 rounded-full ${tone}`} />
          ))}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
          {left} of {pips.length} left
        </span>
        {hints}
      </div>
    </header>
  );
}

function AnswerTrio({
  mode,
  board,
  reveal,
  byId,
}: {
  mode: TrioMode;
  board: NonNullable<DailyView["trio"]>;
  reveal: NonNullable<
    NonNullable<ReturnType<typeof useDailyGame>["reveal"]>["trio"]
  >;
  byId: Map<number, BoardBook>;
}) {
  const answer = reveal.answerIds.map((id) => byId.get(id)!);
  const sum = answer.reduce((s, b) => s + (reveal.ratings[b.id] ?? 0), 0);
  return (
    <>
      <ul className="mt-4 grid grid-cols-3 gap-3">
        {answer.map((b, i) => (
          <motion.li
            key={b.id}
            initial={{ opacity: 0, rotateY: 90 }}
            animate={{ opacity: 1, rotateY: 0 }}
            transition={{ delay: 0.15 * i, duration: 0.4 }}
          >
            <CoverImage
              src={b.coverUrl ?? ""}
              alt=""
              className="aspect-[2/3] w-full rounded-xl border-2 border-[var(--accent)] object-cover shadow-[0_0_30px_-6px_rgba(198,255,61,0.6)]"
            />
            <p className="mt-1.5 line-clamp-2 text-[12px] font-semibold leading-tight text-[var(--text)]">
              {b.title}
            </p>
            <p className="font-mono text-sm font-bold text-[var(--accent)]">
              ★{formatCents(reveal.ratings[b.id] ?? 0)}
            </p>
          </motion.li>
        ))}
      </ul>
      {mode === "exact" && (
        <p className="mt-3 font-mono text-xs text-[var(--text-dim)]">
          {answer
            .map((b) => formatCents(reveal.ratings[b.id] ?? 0))
            .join(" + ")}{" "}
          = {formatCents(sum)} ÷ 3 ={" "}
          <span className="text-[var(--text)]">
            {formatCents(board.targetCents ?? 0)}
          </span>
        </p>
      )}
      {mode === "closest" && (
        <p className="mt-3 font-mono text-xs text-[var(--text-dim)]">
          Each within{" "}
          {formatCents(
            Math.max(
              ...answer.map((b) =>
                Math.abs(
                  (reveal.ratings[b.id] ?? 0) - (board.targetCents ?? 0),
                ),
              ),
            ),
          )}{" "}
          of ★{formatCents(board.targetCents ?? 0)}
        </p>
      )}
    </>
  );
}

/**
 * Hints, as a small chip beside the status line. Optional and OFF by
 * default; it locks once you've guessed, so a share string's "hints" flag
 * means the whole game.
 */
function HintChip({
  hints,
  locked,
  onChange,
}: {
  hints: boolean;
  locked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={hints}
      aria-label={`Hints ${hints ? "on" : "off"}: mark which picks are in the answer`}
      disabled={locked}
      onClick={() => onChange(!hints)}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] transition disabled:cursor-default ${
        hints
          ? "border-[var(--accent)] text-[var(--accent)]"
          : "border-[var(--line-strong)] text-[var(--text-faint)]"
      } ${locked ? "opacity-60" : ""}`}
    >
      <Lightbulb aria-hidden className="h-3 w-3" />
      {hints ? "Hints on" : "Hints off"}
    </button>
  );
}

function MiniCover({
  book,
  mark,
  width = "w-9",
}: {
  book: BoardBook | undefined;
  mark?: boolean;
  /** Tailwind width class; the cover keeps a 2:3 shape. */
  width?: string;
}) {
  return (
    <span className={`relative block ${width} shrink-0`}>
      <CoverImage
        src={book?.coverUrl ?? ""}
        alt=""
        className={`aspect-[2/3] w-full rounded-md border object-cover ${mark === true ? "border-[var(--good)]" : "border-[var(--line)]"} ${mark === false ? "opacity-40 grayscale" : ""}`}
        fallback={
          <span className="grid aspect-[2/3] w-full place-items-center rounded-md border border-[var(--line)] bg-[var(--panel-2)] text-xs font-bold text-[var(--text-dim)]">
            {book?.title.slice(0, 1)}
          </span>
        }
      />
      {mark !== undefined && (
        <span
          className={`absolute -right-1.5 -top-1.5 grid h-4 w-4 place-items-center rounded-full text-[var(--bg)] ${mark ? "bg-[var(--good)]" : "bg-[var(--text-faint)]"}`}
        >
          {mark ? (
            <Check aria-label="in the answer" className="h-3 w-3" />
          ) : (
            <X aria-label="not in the answer" className="h-3 w-3" />
          )}
        </span>
      )}
    </span>
  );
}

function GuessRow({
  index,
  result,
  byId,
  hints,
}: {
  index: number;
  result: TrioResult;
  byId: Map<number, BoardBook>;
  hints: boolean;
}) {
  const { verdict, band } = verdictOf(result);
  return (
    <div className="panel flex items-center gap-3 rounded-2xl px-3 py-2.5">
      <span className="w-4 font-mono text-xs text-[var(--text-faint)]">
        {index + 1}
      </span>
      <span className="flex gap-1.5">
        {result.ids.map((id, i) => (
          <MiniCover
            key={id}
            book={byId.get(id)}
            mark={hints && result.inAnswer ? result.inAnswer[i] : undefined}
          />
        ))}
      </span>
      <span className="ml-auto text-right">
        <span className="display block text-2xl font-bold text-[var(--text)]">
          {formatCents(result.avgCents)}
        </span>
        <span
          className={`mt-0.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${BAND_STYLE[band]}`}
        >
          {verdict}
        </span>
      </span>
    </div>
  );
}

/** A past guess, compact for the play screen; tap a cover to find it. */
function GuessChip({
  index,
  result,
  byId,
  hints,
  onJump,
}: {
  index: number;
  result: TrioResult;
  byId: Map<number, BoardBook>;
  hints: boolean;
  onJump: (id: number) => void;
}) {
  const { verdict, band } = verdictOf(result);
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--panel)] py-1 pl-2 pr-2.5">
      <span className="font-mono text-[10px] text-[var(--text-faint)]">
        {index + 1}
      </span>
      <span className="flex gap-1">
        {result.ids.map((id, i) => (
          <button
            key={id}
            type="button"
            onClick={() => onJump(id)}
            aria-label={`Show ${byId.get(id)?.title ?? "book"}`}
            className="block w-6"
          >
            <MiniCover
              book={byId.get(id)}
              width="w-6"
              mark={hints && result.inAnswer ? result.inAnswer[i] : undefined}
            />
          </button>
        ))}
      </span>
      <span className="text-right leading-tight">
        <span className="block font-mono text-[13px] font-bold text-[var(--text)]">
          {formatCents(result.avgCents)}
        </span>
        <span
          className={`mt-0.5 inline-block rounded-full border px-1.5 font-mono text-[9px] uppercase tracking-[0.08em] ${BAND_STYLE[band]}`}
        >
          {verdict}
        </span>
      </span>
    </div>
  );
}

function verdictOf(result: TrioResult): {
  verdict: string;
  band: keyof typeof BAND_STYLE;
} {
  if (result.solved) return { verdict: "Got it", band: "exact" };
  if (result.correct !== null)
    return {
      verdict: `${result.correct} of 3 right`,
      band:
        result.correct === 2 ? "close" : result.correct === 1 ? "near" : "far",
    };
  const band = bandFor(result.deltaCents ?? 99);
  return {
    verdict: `${result.direction === "high" ? "Too high ↓" : "Too low ↑"} ${formatCents(Math.abs(result.deltaCents ?? 0))}`,
    band,
  };
}

/** After the game: all fifteen, by rating, the answer lit up. */
function RankedBoard({
  books,
  reveal,
  guessed,
  onInfo,
}: {
  books: ReadonlyArray<BoardBook>;
  reveal: { answerIds: ReadonlyArray<number>; ratings: Record<number, number> };
  guessed: Set<number>;
  onInfo: (id: number) => void;
}) {
  const ranked = [...books].sort(
    (a, b) => (reveal.ratings[b.id] ?? 0) - (reveal.ratings[a.id] ?? 0),
  );
  return (
    <section aria-label="The board, ranked" className="panel rounded-3xl p-3">
      <h2 className="px-1 pb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text-dim)]">
        The board, ranked
      </h2>
      <ol className="space-y-1">
        {ranked.map((b, i) => {
          const answer = reveal.answerIds.includes(b.id);
          return (
            <li key={b.id}>
              <button
                type="button"
                onClick={() => onInfo(b.id)}
                className={`flex w-full items-center gap-3 rounded-2xl px-2 py-1.5 text-left ${answer ? "bg-[var(--good-soft)] ring-1 ring-[var(--accent)]" : ""}`}
              >
                <span className="w-5 text-right font-mono text-[11px] text-[var(--text-faint)]">
                  {i + 1}
                </span>
                <span className="w-8 shrink-0">
                  <MiniCover book={b} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-[var(--text)]">
                    {b.title}
                  </span>
                  <span className="block truncate text-[11px] text-[var(--text-dim)]">
                    {b.authors[0]}
                    {guessed.has(b.id) ? " · you tried it" : ""}
                  </span>
                </span>
                <span
                  className={`font-mono text-sm font-bold ${answer ? "text-[var(--accent)]" : "text-[var(--text)]"}`}
                >
                  ★{formatCents(reveal.ratings[b.id] ?? 0)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-center font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
        Hardcover community averages ·{" "}
        <a
          href="https://hardcover.app"
          target="_blank"
          rel="noreferrer"
          className="text-[var(--text-dim)]"
        >
          hardcover.app
        </a>
      </p>
    </section>
  );
}

/**
 * Everything about a book except how it's rated: tap ⓘ (or long-press a
 * tile). Select / remove from here too.
 */
function BookSheet({
  book,
  selectedIndex,
  full,
  over,
  known,
  onToggle,
  onClose,
}: {
  book: BoardBook | undefined;
  selectedIndex: number;
  full: boolean;
  over: boolean;
  known: boolean | undefined;
  onToggle: () => void;
  onClose: () => void;
}) {
  // Keep the last book while the sheet animates out.
  const last = useRef<BoardBook | undefined>(book);
  if (book) last.current = book;
  const b = book ?? last.current;
  const selected = selectedIndex >= 0;
  return (
    <Sheet
      open={Boolean(book)}
      title="About this book"
      onClose={onClose}
      footer={
        over ? undefined : (
          <button
            type="button"
            onClick={onToggle}
            disabled={!selected && full}
            className={`${selected ? "btn-secondary" : "btn-primary"} w-full rounded-2xl px-5 text-sm disabled:opacity-40`}
          >
            {selected
              ? `Remove from your trio (pick ${selectedIndex + 1})`
              : full
                ? "Trio full: remove a pick first"
                : "Add to your trio"}
          </button>
        )
      }
    >
      {b && (
        <div className="space-y-4">
          <div className="flex gap-4">
            <CoverImage
              src={b.coverUrl ?? ""}
              alt=""
              className="aspect-[2/3] w-24 shrink-0 rounded-xl border border-[var(--line)] object-cover"
            />
            <div className="min-w-0 space-y-1.5">
              <h3 className="display text-xl font-bold leading-tight text-[var(--text)]">
                {b.title}
              </h3>
              <p className="text-sm text-[var(--text-dim)]">
                {b.authors.join(", ")}
              </p>
              <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-faint)]">
                {joinMeta(b.year, b.pages ? `${b.pages} pages` : null)}
              </p>
              {b.series && (
                <p className="inline-flex rounded-full border border-[var(--line-strong)] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text)]">
                  {formatSeries(b.series)}
                </p>
              )}
            </div>
          </div>
          <ul className="flex flex-wrap gap-1.5" aria-label="Genre and moods">
            {[formatGenre(b.genre), ...b.moods].filter(Boolean).map((t, i) => (
              <li
                key={t}
                className={`rounded-full px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] ${i === 0 ? "bg-[var(--accent)] text-[var(--on-accent)]" : "border border-[var(--line-strong)] text-[var(--text-dim)]"}`}
              >
                {t}
              </li>
            ))}
          </ul>
          {known === false && !over && (
            <p className="text-xs text-[var(--text-faint)]">
              Your guesses rule this one out.
            </p>
          )}
          <p className="text-[14px] leading-relaxed text-[var(--text)]">
            {b.about ?? "No description on Hardcover yet."}
          </p>
        </div>
      )}
    </Sheet>
  );
}

function Tray({
  selected,
  pending,
  alreadyGuessed,
  nudge,
  error,
  guessesLeft,
  shake,
  onJump,
  onClear,
  onSubmit,
}: {
  selected: Array<BoardBook>;
  pending: boolean;
  alreadyGuessed: boolean;
  nudge: boolean;
  error: string | null;
  guessesLeft: number;
  shake: number;
  onJump: (id: number) => void;
  onClear: () => void;
  onSubmit: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const ready = selected.length === 3 && !alreadyGuessed;
  const message =
    error ??
    (nudge
      ? "Full: tap a pick to swap"
      : alreadyGuessed
        ? "Tried: swap one to guess"
        : selected.length === 3
          ? "Lock it in?"
          : `Pick ${3 - selected.length} more`);
  return (
    <div className="mt-1 shrink-0">
      <motion.div
        key={shake}
        animate={
          reduceMotion || shake === 0 ? undefined : { x: [0, -8, 8, -5, 5, 0] }
        }
        transition={{ duration: 0.36 }}
        className="mx-auto flex max-w-md items-center gap-2 rounded-[22px] border border-[var(--line-strong)] bg-[rgba(20,20,31,0.96)] p-2 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl"
      >
        <div className="flex gap-1.5 pl-1">
          {[0, 1, 2].map((i) => {
            const book = selected[i];
            return book ? (
              <button
                key={book.id}
                type="button"
                onClick={() => onJump(book.id)}
                aria-label={`Show pick ${i + 1}: ${book.title}`}
                className="relative block w-9"
              >
                <MiniCover book={book} />
                <span className="absolute -left-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-[var(--accent)] font-mono text-[9px] font-black text-[var(--on-accent)]">
                  {i + 1}
                </span>
              </button>
            ) : (
              <span
                key={i}
                className="grid aspect-[2/3] w-9 place-items-center rounded-md border border-dashed border-[var(--line-strong)] font-mono text-[10px] text-[var(--text-faint)]"
              >
                {i + 1}
              </span>
            );
          })}
        </div>
        <div className="min-w-0 flex-1 px-1">
          <p
            className={`line-clamp-2 text-xs leading-tight ${error ? "text-[var(--danger)]" : nudge || alreadyGuessed ? "text-[var(--gold)]" : "text-[var(--text-dim)]"}`}
            aria-live="polite"
          >
            {message}
          </p>
          <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
            {guessesLeft} left
            {selected.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="-my-2 px-1 py-2 uppercase text-[var(--text-dim)] underline decoration-dotted underline-offset-2"
              >
                Clear
              </button>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onSubmit}
          disabled={!ready || pending}
          className="btn-primary rounded-2xl px-5 text-sm disabled:opacity-40"
        >
          {pending ? "…" : "Guess"}
        </button>
      </motion.div>
    </div>
  );
}
