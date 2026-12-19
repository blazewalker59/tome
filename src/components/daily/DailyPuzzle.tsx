import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Copy, Lightbulb, RotateCcw, Sparkles, X } from "lucide-react";
import type { BoardBook, DailyBoard, DailyReveal } from "@/server/daily";
import type { GuessResult } from "@/lib/puzzle/play";
import { CoverImage } from "@/components/CoverImage";
import { formatCents } from "@/lib/puzzle/generate";
import { bandFor, gameStatus, shareText } from "@/lib/puzzle/play";
import { formatGenre } from "@/lib/cards/style";
import { checkGuessFn, revealDailyFn } from "@/server/daily";

/**
 * The daily rating puzzle. One board of 15 books with hidden Hardcover
 * averages; pick the one trio whose average equals the target.
 *
 * State lives in localStorage per (date, difficulty), so a reload resumes
 * the game and a finished day stays finished. Nothing is stored server-side
 * and no account is involved.
 */

interface SavedGame {
  hints: boolean;
  guesses: Array<GuessResult>;
  reveal: DailyReveal | null;
}

const EMPTY: SavedGame = { hints: false, guesses: [], reveal: null };

function storageKey(board: DailyBoard, override: string | undefined): string {
  return `tome-daily:v1:${board.date}:${override ?? "auto"}`;
}

function load(key: string): SavedGame {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as SavedGame) } : EMPTY;
  } catch {
    return EMPTY;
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

const DIFFICULTY_LABEL = { easy: "Easy", medium: "Medium", hard: "Hard" };

export function DailyPuzzle({
  board,
  difficultyOverride,
  footer,
}: {
  board: DailyBoard;
  difficultyOverride?: string;
  footer?: React.ReactNode;
}) {
  const key = storageKey(board, difficultyOverride);
  const [game, setGame] = useState<SavedGame>(EMPTY);
  const [hydrated, setHydrated] = useState(false);
  const [selected, setSelected] = useState<Array<string>>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const reduceMotion = useReducedMotion();
  const endRef = useRef<HTMLDivElement>(null);
  const wasPlaying = useRef(true);

  useEffect(() => {
    const saved = load(key);
    wasPlaying.current = gameStatus(saved.guesses) === "playing";
    setGame(saved);
    setSelected([]);
    setHydrated(true);
  }, [key]);

  function save(next: SavedGame) {
    setGame(next);
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Private mode / quota: the game still works for this session.
    }
  }

  const status = gameStatus(game.guesses);
  const over = status !== "playing";
  // Bring the result into view on the guess that ends the game — but not
  // when a finished day is merely reloaded.
  useEffect(() => {
    if (!hydrated) return;
    if (over && wasPlaying.current && game.guesses.length > 0) {
      endRef.current?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    }
    wasPlaying.current = !over;
  }, [over, hydrated, game.guesses.length, reduceMotion]);
  const byId = useMemo(
    () => new Map(board.books.map((b) => [b.id, b])),
    [board.books],
  );

  // Hint knowledge accumulated across guesses: confirmed in / confirmed out.
  const knowledge = useMemo(() => {
    const known = new Map<string, boolean>();
    if (!game.hints) return known;
    for (const g of game.guesses) {
      g.ids.forEach((id, i) => {
        if (g.inAnswer) known.set(id, g.inAnswer[i]!);
      });
    }
    return known;
  }, [game]);

  const alreadyGuessed = useMemo(() => {
    if (selected.length !== 3) return false;
    const key3 = [...selected].sort().join("|");
    return game.guesses.some((g) => [...g.ids].sort().join("|") === key3);
  }, [selected, game.guesses]);

  // Fetch the reveal once the game ends (or recover it after a reload).
  useEffect(() => {
    if (!hydrated || !over || game.reveal) return;
    let cancelled = false;
    revealDailyFn({
      data: {
        date: board.date,
        difficulty: difficultyOverride as never,
        guesses: game.guesses.map((g) => g.ids),
      },
    })
      .then((reveal) => {
        if (!cancelled) save({ ...game, reveal });
      })
      .catch(() => {
        if (!cancelled) setError("Couldn't load the answer. Reload to retry.");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, over, game.reveal]);

  function toggle(id: string) {
    if (over || pending) return;
    setError(null);
    setSelected((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 3
          ? [...prev, id]
          : prev,
    );
  }

  async function submit() {
    if (selected.length !== 3 || alreadyGuessed || pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await checkGuessFn({
        data: {
          date: board.date,
          difficulty: difficultyOverride as never,
          ids: selected,
          hints: game.hints,
        },
      });
      save({ ...game, guesses: [...game.guesses, result] });
      setSelected([]);
      if (!result.solved) setShake((n) => n + 1);
    } catch {
      setError("That guess didn't go through. Try again.");
    } finally {
      setPending(false);
    }
  }

  function reset() {
    save(EMPTY);
    setSelected([]);
  }

  return (
    <div className="space-y-5 pb-44">
      <Masthead board={board} game={game} status={status} />

      <HintToggle
        hints={game.hints}
        locked={game.guesses.length > 0}
        onChange={(hints) => save({ ...game, hints })}
      />

      {game.guesses.length > 0 && (
        <ol className="space-y-2" aria-label="Your guesses">
          <AnimatePresence initial={false}>
            {game.guesses.map((g, i) => (
              <motion.li
                key={g.ids.join("|")}
                initial={reduceMotion ? false : { opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28 }}
              >
                <GuessRow index={i} guess={g} byId={byId} hints={game.hints} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}

      <div ref={endRef} className="scroll-mt-24" />
      {over && (
        <EndPanel
          board={board}
          game={game}
          status={status}
          byId={byId}
          onReset={reset}
        />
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
                reveal={game.reveal}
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
        {footer}
      </section>

      {!over && hydrated && (
        <Tray
          selected={selected.map((id) => byId.get(id)!)}
          pending={pending}
          alreadyGuessed={alreadyGuessed}
          error={error}
          guessesLeft={board.maxGuesses - game.guesses.length}
          shake={shake}
          onRemove={(id) => toggle(id)}
          onSubmit={submit}
        />
      )}
      {over && error && (
        <p className="text-center text-sm text-[var(--danger)]">{error}</p>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function Masthead({
  board,
  game,
  status,
}: {
  board: DailyBoard;
  game: SavedGame;
  status: string;
}) {
  const pretty = new Date(`${board.date}T12:00:00Z`).toLocaleDateString(
    "en-US",
    { month: "short", day: "numeric", timeZone: "UTC" },
  );
  return (
    <header className="rise-in text-center">
      <p className="eyebrow">
        Tome Daily · #{board.number} · {pretty} ·{" "}
        {DIFFICULTY_LABEL[board.difficulty]}
      </p>
      <h1 className="display mt-3 text-[1.35rem] font-bold text-[var(--text)] sm:text-3xl">
        Find the three books averaging
      </h1>
      <p
        className="display text-holo mt-1 text-[4.25rem] font-black leading-none sm:text-8xl"
        aria-label={`target average ${formatCents(board.targetCents)} stars`}
      >
        ★{formatCents(board.targetCents)}
      </p>
      <div
        className="mt-4 flex items-center justify-center gap-1.5"
        aria-label={`${board.maxGuesses - game.guesses.length} guesses left`}
      >
        {Array.from({ length: board.maxGuesses }, (_, i) => {
          const g = game.guesses[i];
          const tone = g
            ? g.solved
              ? "bg-[var(--rarity-uncommon)]"
              : bandFor(g.deltaCents) === "close"
                ? "bg-[var(--rarity-rare)]"
                : bandFor(g.deltaCents) === "near"
                  ? "bg-[var(--rarity-legendary)]"
                  : "bg-[var(--danger)]"
            : "bg-[var(--track-bg)]";
          return <span key={i} className={`h-2 w-8 rounded-full ${tone}`} />;
        })}
      </div>
      <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
        {status === "playing"
          ? `${board.maxGuesses - game.guesses.length} of ${board.maxGuesses} guesses left · pick 3`
          : status === "won"
            ? "Solved"
            : "Out of guesses"}
      </p>
    </header>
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
  guess,
  byId,
  hints,
}: {
  index: number;
  guess: GuessResult;
  byId: Map<string, BoardBook>;
  hints: boolean;
}) {
  const band = bandFor(guess.deltaCents);
  const verdict =
    guess.direction === "exact"
      ? "Bullseye"
      : guess.direction === "high"
        ? "Too high"
        : "Too low";
  return (
    <div className="panel flex items-center gap-3 rounded-2xl px-3 py-2.5">
      <span className="w-4 font-mono text-xs text-[var(--text-faint)]">
        {index + 1}
      </span>
      <span className="flex gap-1.5">
        {guess.ids.map((id, i) => (
          <MiniCover
            key={id}
            book={byId.get(id)}
            mark={hints && guess.inAnswer ? guess.inAnswer[i] : undefined}
          />
        ))}
      </span>
      <span className="ml-auto text-right">
        <span className="display block text-2xl font-bold text-[var(--text)]">
          {formatCents(guess.avgCents)}
        </span>
        <span
          className={`mt-0.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${BAND_STYLE[band]}`}
        >
          {verdict}
          {guess.direction !== "exact" && (
            <>
              {" "}
              {guess.direction === "high" ? "↓" : "↑"}{" "}
              {formatCents(Math.abs(guess.deltaCents))}
            </>
          )}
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
  reveal,
  disabled,
  onToggle,
}: {
  book: BoardBook;
  order: number;
  selectedIndex: number;
  known: boolean | undefined;
  reveal: DailyReveal | null;
  disabled: boolean;
  onToggle: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const selected = selectedIndex >= 0;
  const inAnswer = reveal?.answerIds.includes(book.id) ?? false;
  const rating = reveal?.ratings[book.id];
  const ring = reveal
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
        {selected && !reveal && (
          <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-[var(--accent)] font-mono text-xs font-bold text-[var(--on-accent)]">
            {selectedIndex + 1}
          </span>
        )}
        {known === true && !reveal && (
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
  onRemove: (id: string) => void;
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

function EndPanel({
  board,
  game,
  status,
  byId,
  onReset,
}: {
  board: DailyBoard;
  game: SavedGame;
  status: string;
  byId: Map<string, BoardBook>;
  onReset: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const text = shareText({
    number: board.number,
    targetCents: board.targetCents,
    guesses: game.guesses,
    hints: game.hints,
  });
  const answer = game.reveal?.answerIds.map((id) => byId.get(id)!) ?? [];
  const ratings = game.reveal?.ratings ?? {};
  const sum = answer.reduce((s, b) => s + (ratings[b.id] ?? 0), 0);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="panel rounded-3xl p-5 text-center"
      aria-live="polite"
    >
      <p className="eyebrow">
        {status === "won" ? "Pulled it off" : "The shelf wins today"}
      </p>
      <h2
        className={`display mt-2 text-3xl font-black ${status === "won" ? "text-holo" : "text-[var(--text)]"}`}
      >
        {status === "won"
          ? `Solved in ${game.guesses.length}/${board.maxGuesses}`
          : "Here's the trio"}
      </h2>

      {answer.length === 3 ? (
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
                  ★{formatCents(ratings[b.id] ?? 0)}
                </p>
              </motion.li>
            ))}
          </ul>
          <p className="mt-3 font-mono text-xs text-[var(--text-dim)]">
            {answer.map((b) => formatCents(ratings[b.id] ?? 0)).join(" + ")} ={" "}
            {formatCents(sum)} ÷ 3 ={" "}
            <span className="text-[var(--text)]">
              {formatCents(board.targetCents)}
            </span>
          </p>
        </>
      ) : (
        <p className="mt-4 text-sm text-[var(--text-dim)]">Revealing…</p>
      )}

      <pre className="mt-5 whitespace-pre-wrap rounded-2xl border border-[var(--line)] bg-[var(--surface-muted)] px-4 py-3 text-left font-mono text-sm leading-relaxed text-[var(--text)]">
        {text}
      </pre>
      <div className="mt-3 flex flex-col gap-2">
        <button
          type="button"
          onClick={copy}
          className="btn-primary w-full rounded-2xl text-sm"
        >
          {copied ? (
            <Check aria-hidden className="h-4 w-4" />
          ) : (
            <Copy aria-hidden className="h-4 w-4" />
          )}
          {copied ? "Copied" : "Copy result"}
        </button>
        <button
          type="button"
          disabled
          title="Arrives with Ex Libris"
          className="btn-secondary w-full rounded-2xl text-xs opacity-60"
        >
          <Sparkles aria-hidden className="h-4 w-4" />
          Save today's 15 as unread cards · soon
        </button>
        <button
          type="button"
          onClick={onReset}
          className="mx-auto mt-1 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)] hover:text-[var(--text)]"
        >
          <RotateCcw aria-hidden className="h-3 w-3" />
          Prototype: replay today
        </button>
      </div>
    </motion.section>
  );
}
