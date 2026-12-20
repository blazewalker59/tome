import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Info, Lightbulb, X } from "lucide-react";
import type { BoardBook, DailyView, DemoParams } from "@/server/daily";
import type { TrioResult } from "@/lib/puzzle/play";
import type { TrioMode } from "@/lib/puzzle/types";
import { CoverImage } from "@/components/CoverImage";
import { Sheet } from "@/components/Sheet";
import { DailyEnd } from "@/components/daily/DailyEnd";
import { Masthead } from "@/components/daily/Masthead";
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
  startAtEnd = false,
}: {
  view: DailyView;
  demo?: DemoParams;
  /** Shown while playing: back to the intro card. */
  onBack?: () => void;
  /** Opened on an already-finished game: scroll to the result. */
  startAtEnd?: boolean;
}) {
  const board = view.trio!;
  const mode = view.mode as TrioMode;
  const game = useDailyGame(view, demo);
  useImmersive(game.hydrated && game.status === "playing");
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
  const over = game.status !== "playing";
  const byId = useMemo(
    () => new Map(board.books.map((b) => [b.id, b])),
    [board.books],
  );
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

  const knowledge = useMemo(() => {
    const known = new Map<number, boolean>();
    if (game.hints)
      for (const r of results)
        r.ids.forEach((id, i) => r.inAnswer && known.set(id, r.inAnswer[i]!));
    // "0 of 3 right" rules all three out, hints or not.
    for (const id of ruledOut(results)) known.set(id, false);
    return known;
  }, [results, game.hints]);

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

  return (
    <div
      className={`space-y-5 ${over ? "pb-6" : "pb-[calc(9rem+env(safe-area-inset-bottom))]"}`}
    >
      <Masthead
        view={view}
        onBack={game.status === "playing" ? onBack : undefined}
        instruction={instruction(mode, board.targetCents)}
        bigTarget={mode === "exact" ? board.targetCents : null}
        pips={Array.from({ length: board.maxGuesses }, (_, i) =>
          results[i] ? pipTone(results[i]) : "bg-[var(--track-bg)]",
        )}
        status={
          game.status === "playing"
            ? `${board.maxGuesses - results.length} of ${board.maxGuesses} guesses left`
            : game.status === "won"
              ? "Solved"
              : "Out of guesses"
        }
        accessory={
          <HintChip
            hints={game.hints}
            locked={results.length > 0}
            onChange={(h) => game.setHints(h)}
          />
        }
      />

      {results.length > 0 && (
        <ol className="space-y-2" aria-label="Your guesses">
          <AnimatePresence initial={false}>
            {results.map((r, i) => (
              <motion.li
                key={r.ids.join("|")}
                initial={reduceMotion ? false : { opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28 }}
              >
                <GuessRow index={i} result={r} byId={byId} hints={game.hints} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}

      <div ref={endRef} className="scroll-mt-24" />
      {over && (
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
      )}

      <section aria-label="Board">
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 lg:gap-3">
          {board.books.map((book, i) => (
            <li key={book.id} className="flex">
              <Tile
                book={book}
                order={i}
                selectedIndex={selected.indexOf(book.id)}
                known={knowledge.get(book.id)}
                rating={game.reveal?.trio?.ratings[book.id]}
                inAnswer={
                  game.reveal?.trio?.answerIds.includes(book.id) ?? false
                }
                revealed={Boolean(game.reveal?.trio)}
                disabled={over}
                onToggle={() => toggle(book.id)}
                onInfo={() => setInfo(book.id)}
              />
            </li>
          ))}
        </ul>
        <p className="mt-6 text-center font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
          Ratings are Hardcover community averages, to two decimals ·{" "}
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

      {!over && game.hydrated && (
        <Tray
          selected={selected.map((id) => byId.get(id)!)}
          pending={game.pending}
          alreadyGuessed={alreadyGuessed}
          nudge={nudge}
          error={game.error}
          guessesLeft={board.maxGuesses - results.length}
          shake={shake}
          onRemove={toggle}
          onClear={() => {
            setNudge(false);
            setSelected([]);
          }}
          onSubmit={submit}
        />
      )}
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
      {over && game.error && (
        <p className="text-center text-sm text-[var(--danger)]">{game.error}</p>
      )}
    </div>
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
}: {
  book: BoardBook | undefined;
  mark?: boolean;
}) {
  return (
    <span className="relative block w-9 shrink-0">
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
  let verdict: string;
  let band: keyof typeof BAND_STYLE;
  if (result.solved) {
    verdict = "Got it";
    band = "exact";
  } else if (result.correct !== null) {
    verdict = `${result.correct} of 3 right`;
    band =
      result.correct === 2 ? "close" : result.correct === 1 ? "near" : "far";
  } else {
    band = bandFor(result.deltaCents ?? 99);
    verdict = `${result.direction === "high" ? "Too high ↓" : "Too low ↑"} ${formatCents(Math.abs(result.deltaCents ?? 0))}`;
  }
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

/** Long-press (touch or mouse) without firing the tap that follows. */
function useLongPress(onLongPress: () => void, ms = 450) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    /** True once if the last press was a long press (swallow its click). */
    consume: () => {
      const f = fired.current;
      fired.current = false;
      return f;
    },
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        cancel();
        timer.current = window.setTimeout(() => {
          fired.current = true;
          onLongPress();
        }, ms);
      },
      onPointerMove: (e: React.PointerEvent) => {
        const s = start.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
  };
}

/** "Fantasy · Adventurous · Dark" */
function typeLine(book: BoardBook): string {
  // Genre + the top mood: fits one line on a 390px phone.
  return joinMeta(formatGenre(book.genre), book.moods[0]);
}

function Tile({
  book,
  order,
  selectedIndex,
  known,
  rating,
  inAnswer,
  revealed,
  disabled,
  onToggle,
  onInfo,
}: {
  book: BoardBook;
  order: number;
  selectedIndex: number;
  known: boolean | undefined;
  rating: number | undefined;
  inAnswer: boolean;
  revealed: boolean;
  disabled: boolean;
  onToggle: () => void;
  onInfo: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const selected = selectedIndex >= 0;
  const press = useLongPress(onInfo);
  const frame = revealed
    ? inAnswer
      ? "border-[var(--accent)] shadow-[0_0_28px_-6px_rgba(198,255,61,0.55)]"
      : "border-[var(--line)] opacity-55"
    : selected
      ? "border-[var(--accent)] shadow-[0_0_0_1px_var(--accent),0_10px_30px_-12px_rgba(198,255,61,0.55)]"
      : known === false
        ? "border-[var(--line)] opacity-45"
        : "border-[var(--line)]";
  const meta = joinMeta(book.year, book.pages ? `${book.pages} pp` : null);
  return (
    <div
      className={`relative flex w-full flex-col overflow-hidden rounded-2xl border bg-[var(--panel)] transition ${frame}`}
    >
      <button
        type="button"
        onClick={() => !press.consume() && onToggle()}
        {...(disabled ? {} : press.handlers)}
        disabled={disabled}
        aria-pressed={selected}
        aria-label={`${book.title} by ${book.authors[0] ?? "unknown"}${rating !== undefined ? `, rated ${formatCents(rating)}` : ""}`}
        className="flex w-full flex-1 select-none flex-col text-left [-webkit-touch-callout:none] disabled:cursor-default"
      >
        <span className="relative block w-full bg-[var(--panel-2)]">
          <CoverImage
            src={book.coverUrl ?? ""}
            alt=""
            loading="lazy"
            draggable={false}
            className="aspect-[4/5] w-full object-cover object-top"
            fallback={
              <span className="grid aspect-[4/5] w-full place-items-center p-3 text-center text-sm font-bold text-[var(--text-dim)]">
                {book.title}
              </span>
            }
          />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-[linear-gradient(to_top,rgba(8,8,14,0.85),transparent)]" />
          {meta && (
            <span className="absolute bottom-1.5 left-2 font-mono text-[10px] font-semibold tracking-[0.04em] text-white/90">
              {meta}
            </span>
          )}
          {selected && !revealed && (
            <span className="absolute left-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-[var(--accent)] font-mono text-sm font-bold text-[var(--on-accent)] shadow">
              {selectedIndex + 1}
            </span>
          )}
          {known === true && !revealed && !selected && (
            <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-[var(--good)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[var(--bg)]">
              <Check aria-hidden className="h-2.5 w-2.5" /> In
            </span>
          )}
          {rating !== undefined && (
            <motion.span
              initial={reduceMotion ? false : { opacity: 0, scale: 0.6, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{
                delay: reduceMotion ? 0 : 0.06 * order,
                type: "spring",
                stiffness: 420,
                damping: 22,
              }}
              className={`absolute bottom-1.5 right-1.5 rounded-lg px-1.5 py-0.5 font-mono text-sm font-bold ${inAnswer ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[rgba(10,10,18,0.85)] text-[var(--text)]"}`}
            >
              ★{formatCents(rating)}
            </motion.span>
          )}
        </span>
        <span className="flex flex-1 flex-col px-2.5 pb-2.5 pt-2">
          <span className="line-clamp-2 text-[13px] font-semibold leading-tight text-[var(--text)]">
            {book.title}
          </span>
          <span className="mt-0.5 truncate text-[11px] text-[var(--text-dim)]">
            {book.authors[0]}
          </span>
          {typeLine(book) && (
            <span className="mt-1.5 truncate font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--accent)]">
              {typeLine(book)}
            </span>
          )}
          {book.hook && (
            <span className="mt-1 line-clamp-3 text-[11.5px] leading-snug text-[var(--text-dim)]">
              {book.hook}
            </span>
          )}
        </span>
      </button>
      <button
        type="button"
        onClick={onInfo}
        aria-label={`About ${book.title}`}
        className="absolute right-1 top-1 grid h-9 w-9 place-items-center rounded-full"
      >
        <span className="grid h-7 w-7 place-items-center rounded-full bg-[rgba(8,8,14,0.7)] text-white/90 ring-1 ring-white/15 backdrop-blur">
          <Info aria-hidden className="h-4 w-4" />
        </span>
      </button>
    </div>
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
  onRemove,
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
  onRemove: (id: number) => void;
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
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:bottom-4">
      <motion.div
        key={shake}
        animate={
          reduceMotion || shake === 0 ? undefined : { x: [0, -8, 8, -5, 5, 0] }
        }
        transition={{ duration: 0.36 }}
        className="pointer-events-auto mx-auto flex max-w-md items-center gap-2 rounded-[22px] border border-[var(--line-strong)] bg-[rgba(20,20,31,0.96)] p-2 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl"
      >
        <div className="flex gap-1.5 pl-1">
          {[0, 1, 2].map((i) => {
            const book = selected[i];
            return book ? (
              <button
                key={book.id}
                type="button"
                onClick={() => onRemove(book.id)}
                aria-label={`Remove ${book.title}`}
                className="relative block w-9"
              >
                <MiniCover book={book} />
                <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-[var(--panel-2)] text-[var(--text-dim)] ring-1 ring-[var(--line-strong)]">
                  <X aria-hidden className="h-2.5 w-2.5" />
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
