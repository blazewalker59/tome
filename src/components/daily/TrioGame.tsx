import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Lightbulb, X } from "lucide-react";
import type { BoardBook, DailyView, DemoParams } from "@/server/daily";
import type { TrioResult } from "@/lib/puzzle/play";
import type { TrioMode } from "@/lib/puzzle/types";
import { CoverImage } from "@/components/CoverImage";
import { DailyEnd } from "@/components/daily/DailyEnd";
import { Masthead } from "@/components/daily/Masthead";
import { useDailyGame } from "@/components/daily/useDailyGame";
import { formatGenre } from "@/lib/cards/style";
import { bandFor, formatCents, trioShareText } from "@/lib/puzzle/play";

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
      return "Find the three highest-rated books";
    case "lowest":
      return "Find the three lowest-rated books";
    case "middle":
      return "Find the three books in the middle: ranked 7th, 8th and 9th of 15";
    case "closest":
      return `Find the three books whose ratings are each closest to ★${formatCents(targetCents ?? 0)}`;
    case "exact":
      return "Find the three books averaging";
  }
}

const BAND_STYLE = {
  exact:
    "border-[var(--rarity-uncommon)] text-[var(--rarity-uncommon)] bg-[var(--rarity-uncommon-soft)]",
  close:
    "border-[var(--rarity-rare)] text-[var(--rarity-rare)] bg-[var(--rarity-rare-soft)]",
  near: "border-[var(--rarity-legendary)] text-[var(--rarity-legendary)] bg-[var(--rarity-legendary-soft)]",
  far: "border-[color:var(--danger)] text-[var(--danger)] bg-[var(--danger-soft)]",
} as const;

function pipTone(r: TrioResult): string {
  if (r.solved) return "bg-[var(--rarity-uncommon)]";
  if (r.correct !== null) {
    return r.correct === 2
      ? "bg-[var(--rarity-rare)]"
      : r.correct === 1
        ? "bg-[var(--rarity-legendary)]"
        : "bg-[var(--danger)]";
  }
  const b = bandFor(r.deltaCents ?? 99);
  return b === "close"
    ? "bg-[var(--rarity-rare)]"
    : b === "near"
      ? "bg-[var(--rarity-legendary)]"
      : "bg-[var(--danger)]";
}

export function TrioGame({
  view,
  demo,
}: {
  view: DailyView;
  demo?: DemoParams;
}) {
  const board = view.trio!;
  const mode = view.mode as TrioMode;
  const game = useDailyGame(view, demo);
  const [selected, setSelected] = useState<Array<number>>([]);
  const [shake, setShake] = useState(0);
  const reduceMotion = useReducedMotion();
  const results = useMemo(() => game.play?.trio ?? [], [game.play]);
  const over = game.status !== "playing";
  const byId = useMemo(
    () => new Map(board.books.map((b) => [b.id, b])),
    [board.books],
  );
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

  const knowledge = useMemo(() => {
    const known = new Map<number, boolean>();
    if (!game.hints) return known;
    for (const r of results)
      r.ids.forEach((id, i) => r.inAnswer && known.set(id, r.inAnswer[i]!));
    return known;
  }, [results, game.hints]);

  const alreadyGuessed = useMemo(() => {
    if (selected.length !== 3) return false;
    const k = [...selected].sort().join("|");
    return results.some((r) => [...r.ids].sort().join("|") === k);
  }, [selected, results]);

  function toggle(id: number) {
    if (over || game.pending) return;
    setSelected((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 3
          ? [...prev, id]
          : prev,
    );
  }

  async function submit() {
    if (selected.length !== 3 || alreadyGuessed) return;
    const res = await game.move(selected);
    if (!res) return;
    setSelected([]);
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
    <div className="space-y-5 pb-44">
      <Masthead
        view={view}
        heading={instruction(mode, board.targetCents)}
        bigTarget={mode === "exact" ? board.targetCents : null}
        pips={Array.from({ length: board.maxGuesses }, (_, i) =>
          results[i] ? pipTone(results[i]) : "bg-[var(--track-bg)]",
        )}
        status={
          game.status === "playing"
            ? `${board.maxGuesses - results.length} of ${board.maxGuesses} guesses left · pick 3`
            : game.status === "won"
              ? "Solved"
              : "Out of guesses"
        }
      />

      <HintToggle
        hints={game.hints}
        locked={results.length > 0}
        onChange={(h) => game.setHints(h)}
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
        <ul className="grid grid-cols-3 gap-x-2.5 gap-y-3.5 sm:grid-cols-5 sm:gap-4">
          {board.books.map((book, i) => (
            <li key={book.id}>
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
          error={game.error}
          guessesLeft={board.maxGuesses - results.length}
          shake={shake}
          onRemove={toggle}
          onSubmit={submit}
        />
      )}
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

function HintToggle({
  hints,
  locked,
  onChange,
}: {
  hints: boolean;
  locked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label
      className={`panel flex items-center gap-3 rounded-2xl px-4 py-3 ${locked ? "opacity-70" : "cursor-pointer"}`}
    >
      <Lightbulb
        aria-hidden
        className={`h-4 w-4 shrink-0 ${hints ? "text-[var(--accent)]" : "text-[var(--text-dim)]"}`}
      />
      <span className="min-w-0 flex-1 text-sm leading-snug text-[var(--text)]">
        Hints
        <span className="block text-xs text-[var(--text-dim)]">
          {locked
            ? hints
              ? "On for this game: picks in the answer are marked"
              : "Off for this game"
            : "Also mark which of your picks are in the answer"}
        </span>
      </span>
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={hints}
        disabled={locked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden
        className={`relative h-6 w-11 shrink-0 rounded-full border border-[var(--line-strong)] transition peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--focus-ring)] ${hints ? "bg-[var(--accent)]" : "bg-[var(--track-bg)]"}`}
      >
        <span
          className={`absolute top-0.5 h-[18px] w-[18px] rounded-full transition-all ${hints ? "left-[22px] bg-[var(--on-accent)]" : "left-0.5 bg-[var(--text-dim)]"}`}
        />
      </span>
    </label>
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
        className={`aspect-[2/3] w-full rounded-md border object-cover ${mark === true ? "border-[var(--rarity-uncommon)]" : "border-[var(--line)]"} ${mark === false ? "opacity-40 grayscale" : ""}`}
        fallback={
          <span className="grid aspect-[2/3] w-full place-items-center rounded-md border border-[var(--line)] bg-[var(--panel-2)] text-xs font-bold text-[var(--text-dim)]">
            {book?.title.slice(0, 1)}
          </span>
        }
      />
      {mark !== undefined && (
        <span
          className={`absolute -right-1.5 -top-1.5 grid h-4 w-4 place-items-center rounded-full text-[var(--bg)] ${mark ? "bg-[var(--rarity-uncommon)]" : "bg-[var(--text-faint)]"}`}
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
}) {
  const reduceMotion = useReducedMotion();
  const selected = selectedIndex >= 0;
  const ring = revealed
    ? inAnswer
      ? "ring-2 ring-[var(--accent)] shadow-[0_0_28px_-4px_rgba(198,255,61,0.55)]"
      : "opacity-55"
    : selected
      ? "ring-2 ring-[var(--accent)] -translate-y-1"
      : known === false
        ? "opacity-40"
        : "";
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={`${book.title} by ${book.authors[0] ?? "unknown"}${rating !== undefined ? `, rated ${formatCents(rating)}` : ""}`}
      className={`group block w-full rounded-xl text-left transition disabled:cursor-default ${ring}`}
    >
      <span className="relative block overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--panel-2)]">
        <CoverImage
          src={book.coverUrl ?? ""}
          alt=""
          loading="lazy"
          className="aspect-[3/4] w-full object-cover object-top"
          fallback={
            <span className="grid aspect-[3/4] w-full place-items-center p-2 text-center text-xs font-bold text-[var(--text-dim)]">
              {book.title}
            </span>
          }
        />
        {selected && !revealed && (
          <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-[var(--accent)] font-mono text-xs font-bold text-[var(--on-accent)]">
            {selectedIndex + 1}
          </span>
        )}
        {known === true && !revealed && (
          <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-[var(--rarity-uncommon)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[var(--bg)]">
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
            className={`absolute inset-x-1.5 bottom-1.5 rounded-lg px-1.5 py-1 text-center font-mono text-sm font-bold backdrop-blur ${inAnswer ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[rgba(10,10,18,0.82)] text-[var(--text)]"}`}
          >
            ★{formatCents(rating)}
          </motion.span>
        )}
      </span>
      <span className="mt-1.5 block line-clamp-2 text-[12px] font-semibold leading-tight text-[var(--text)]">
        {book.title}
      </span>
      <span className="mt-0.5 block truncate text-[11px] text-[var(--text-dim)]">
        {book.authors[0]}
      </span>
      <span className="mt-0.5 block truncate font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-faint)]">
        {formatGenre(book.genre)}
        {book.year ? ` · ${book.year}` : ""}
      </span>
    </button>
  );
}

function Tray({
  selected,
  pending,
  alreadyGuessed,
  error,
  guessesLeft,
  shake,
  onRemove,
  onSubmit,
}: {
  selected: Array<BoardBook>;
  pending: boolean;
  alreadyGuessed: boolean;
  error: string | null;
  guessesLeft: number;
  shake: number;
  onRemove: (id: number) => void;
  onSubmit: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const ready = selected.length === 3 && !alreadyGuessed;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[var(--chrome-bottom)] z-40 px-3 pb-2 sm:bottom-4">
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
                className="block w-9"
              >
                <MiniCover book={book} />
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
          <p className="truncate text-xs text-[var(--text-dim)]">
            {error ??
              (alreadyGuessed
                ? "You've tried this trio"
                : selected.length === 3
                  ? "Lock it in?"
                  : `Pick ${3 - selected.length} more`)}
          </p>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
            {guessesLeft} left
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
