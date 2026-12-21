import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { Check, ChevronLeft, ChevronRight, Info, Plus } from "lucide-react";
import type { MotionValue, PanInfo } from "motion/react";
import type { BoardBook } from "@/server/daily";
import { CoverImage } from "@/components/CoverImage";
import { formatGenre, joinMeta } from "@/lib/cards/style";
import { formatSeries } from "@/lib/catalog/series";

/**
 * The rating board as a deck: one large card in focus, neighbours peeking
 * with depth. Swipe (momentum + spring snap), arrows/Home/End on a
 * keyboard, tap a neighbour to bring it in, tap the focused card or its
 * Pick button to select. Sizes come from the space it's given, so the
 * whole game fits one phone screen.
 */

const SPRING = {
  type: "spring",
  stiffness: 420,
  damping: 40,
  mass: 0.9,
} as const;
const GAP = 12;

export interface CarouselProps {
  books: ReadonlyArray<BoardBook>;
  index: number;
  onIndex: (i: number) => void;
  /** Book id → pick number (0-based) for selected books. */
  picks: ReadonlyMap<number, number>;
  /** Book id → false when the guesses rule it out (true: hint says in). */
  known: ReadonlyMap<number, boolean>;
  disabled: boolean;
  onToggle: (id: number) => void;
  onInfo: (id: number) => void;
}

export function BoardCarousel(props: CarouselProps) {
  const { books, index, onIndex } = props;
  const reduce = useReducedMotion() ?? false;
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 360, h: 460 });
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () =>
      setSize({ w: el.clientWidth || 360, h: el.clientHeight || 460 });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cardH = Math.max(300, Math.round(size.h - 6));
  // ~74% of the width: neighbours visibly peek on a phone.
  const cardW = Math.round(Math.min(size.w * 0.74, cardH * 0.64, 340));
  const step = cardW + GAP;
  const x = useMotionValue(-index * step);
  const dragging = useRef(false);

  useEffect(() => {
    const target = -index * step;
    if (reduce) x.set(target);
    else void animate(x, target, SPRING);
  }, [index, step, reduce, x]);

  function onDragEnd(_: unknown, info: PanInfo) {
    // Momentum: project where the flick would coast, then snap there.
    const projected = x.get() + info.velocity.x * (reduce ? 0 : 0.2);
    const raw = Math.round(-projected / step);
    const target = Math.max(
      0,
      Math.min(books.length - 1, Math.max(index - 4, Math.min(index + 4, raw))),
    );
    if (target === index) void animate(x, -index * step, SPRING);
    else onIndex(target);
    window.setTimeout(() => (dragging.current = false), 0);
  }

  const go = (i: number) => onIndex(Math.max(0, Math.min(books.length - 1, i)));

  return (
    <div
      ref={frame}
      role="region"
      aria-roledescription="carousel"
      aria-label={`Today's ${books.length} books`}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(index + 1);
        else if (e.key === "ArrowLeft") go(index - 1);
        else if (e.key === "Home") go(0);
        else if (e.key === "End") go(books.length - 1);
        else if (
          (e.key === "Enter" || e.key === " ") &&
          e.target === e.currentTarget
        ) {
          const b = books[index];
          if (b) props.onToggle(b.id);
        } else return;
        e.preventDefault();
      }}
      className="relative h-full w-full touch-pan-y select-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    >
      <motion.div
        className="absolute inset-y-0"
        style={{ x, left: (size.w - cardW) / 2, width: books.length * step }}
        drag="x"
        dragConstraints={{ left: -(books.length - 1) * step, right: 0 }}
        dragElastic={0.14}
        dragMomentum={false}
        onDragStart={() => (dragging.current = true)}
        onDragEnd={onDragEnd}
      >
        {books.map((book, i) => (
          <Slide
            key={book.id}
            book={book}
            i={i}
            count={books.length}
            x={x}
            step={step}
            width={cardW}
            height={cardH}
            focused={i === index}
            distance={Math.abs(i - index)}
            reduce={reduce}
            pick={props.picks.get(book.id)}
            known={props.known.get(book.id)}
            disabled={props.disabled}
            onTap={() => {
              if (dragging.current) return;
              if (i !== index) onIndex(i);
              else if (!props.disabled) props.onToggle(book.id);
            }}
            onPick={() => {
              if (dragging.current) return;
              if (i !== index) onIndex(i);
              else props.onToggle(book.id);
            }}
            onInfo={() => props.onInfo(book.id)}
          />
        ))}
      </motion.div>

      {/* Mouse users: arrows (touch swipes). */}
      <button
        type="button"
        aria-label="Previous book"
        disabled={index === 0}
        onClick={() => go(index - 1)}
        className="absolute left-1 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-[var(--line-strong)] bg-[rgba(10,10,18,0.7)] text-[var(--text)] backdrop-blur disabled:opacity-0 [@media(hover:hover)]:grid"
      >
        <ChevronLeft aria-hidden className="h-5 w-5" />
      </button>
      <button
        type="button"
        aria-label="Next book"
        disabled={index === books.length - 1}
        onClick={() => go(index + 1)}
        className="absolute right-1 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-[var(--line-strong)] bg-[rgba(10,10,18,0.7)] text-[var(--text)] backdrop-blur disabled:opacity-0 [@media(hover:hover)]:grid"
      >
        <ChevronRight aria-hidden className="h-5 w-5" />
      </button>
    </div>
  );
}

function Slide({
  book,
  i,
  count,
  x,
  step,
  width,
  height,
  focused,
  distance,
  reduce,
  pick,
  known,
  disabled,
  onTap,
  onPick,
  onInfo,
}: {
  book: BoardBook;
  i: number;
  count: number;
  x: MotionValue<number>;
  step: number;
  width: number;
  height: number;
  focused: boolean;
  distance: number;
  reduce: boolean;
  pick: number | undefined;
  known: boolean | undefined;
  disabled: boolean;
  onTap: () => void;
  onPick: () => void;
  onInfo: () => void;
}) {
  // Distance from centre, in cards, live while dragging.
  const d = useTransform(x, (v) => (v + i * step) / step);
  const scale = useTransform(d, (v) =>
    reduce ? 1 : 1 - 0.09 * Math.min(Math.abs(v), 1.8),
  );
  const rotateY = useTransform(d, (v) =>
    reduce ? 0 : Math.max(-26, Math.min(26, -v * 22)),
  );
  const z = useTransform(d, (v) =>
    reduce ? 0 : -70 * Math.min(Math.abs(v), 2),
  );
  const opacity = useTransform(d, (v) => 1 - 0.42 * Math.min(Math.abs(v), 1.5));

  const selected = pick !== undefined;
  const out = known === false;
  const coverH = Math.round(height * 0.47);
  const meta = joinMeta(
    book.year,
    book.pages ? `${book.pages} pp` : null,
    book.series ? formatSeries(book.series) : null,
  );
  const type = joinMeta(formatGenre(book.genre), book.moods[0]);
  const text = book.about ?? book.hook;

  return (
    <motion.div
      role="group"
      aria-roledescription="slide"
      aria-label={`${i + 1} of ${count}: ${book.title} by ${book.authors[0] ?? "unknown"}${selected ? `, pick ${pick + 1}` : ""}${out ? ", ruled out" : ""}`}
      aria-hidden={distance > 1 ? true : undefined}
      style={{
        position: "absolute",
        left: i * step,
        top: "50%",
        marginTop: -height / 2,
        width,
        height,
        scale,
        rotateY,
        z,
        opacity,
        zIndex: 50 - distance,
        // Per-card perspective: the moving track would flatten a shared one.
        transformPerspective: 900,
      }}
      onClick={onTap}
      className="cursor-pointer"
    >
      <div
        data-selected={selected || undefined}
        className={`relative flex h-full w-full flex-col overflow-hidden rounded-[26px] border bg-[var(--panel)] transition-[border-color,box-shadow] duration-200 ${
          selected
            ? "border-[var(--accent)] shadow-[0_0_0_2px_var(--accent),0_18px_50px_-14px_rgba(198,255,61,0.6)]"
            : "border-[var(--line-strong)] shadow-[0_24px_50px_-20px_rgba(0,0,0,0.9)]"
        } ${out ? "grayscale-[0.85]" : ""}`}
      >
        {/* Cover on its own blurred light, never cropped */}
        <div
          className="relative shrink-0 overflow-hidden"
          style={{ height: coverH }}
        >
          {book.coverUrl && (
            <img
              src={book.coverUrl}
              alt=""
              aria-hidden
              draggable={false}
              className="absolute inset-0 h-full w-full scale-125 object-cover opacity-45 blur-2xl"
            />
          )}
          <span className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_55%,var(--panel))]" />
          <CoverImage
            src={book.coverUrl ?? ""}
            alt=""
            draggable={false}
            loading={distance > 2 ? "lazy" : "eager"}
            className="relative mx-auto mt-4 aspect-[2/3] h-[calc(100%-1.25rem)] w-auto rounded-xl border border-white/10 object-cover shadow-[0_16px_34px_-12px_rgba(0,0,0,0.9)]"
            fallback={
              <span className="relative mx-auto mt-4 grid aspect-[2/3] h-[calc(100%-1.25rem)] place-items-center rounded-xl border border-[var(--line)] bg-[var(--panel-2)] p-3 text-center text-sm font-bold text-[var(--text-dim)]">
                {book.title}
              </span>
            }
          />
          {selected && (
            <>
              <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,rgba(198,255,61,0.22),transparent_45%,rgba(140,110,255,0.22))] mix-blend-screen" />
              <span className="absolute left-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-[var(--accent)] font-mono text-base font-black text-[var(--on-accent)] shadow-[0_0_20px_rgba(198,255,61,0.7)]">
                {pick + 1}
              </span>
            </>
          )}
          {out && !selected && (
            <span className="absolute left-3 top-3 rounded-full bg-[rgba(10,10,18,0.8)] px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-dim)]">
              Ruled out
            </span>
          )}
          {known === true && !selected && (
            <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-[var(--good)] px-2 py-1 font-mono text-[10px] font-bold uppercase text-[var(--bg)]">
              <Check aria-hidden className="h-3 w-3" /> In
            </span>
          )}
          <button
            type="button"
            tabIndex={focused ? 0 : -1}
            aria-label={`About ${book.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onInfo();
            }}
            className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full"
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[rgba(8,8,14,0.7)] text-white/90 ring-1 ring-white/15 backdrop-blur">
              <Info aria-hidden className="h-4 w-4" />
            </span>
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col px-4 pb-3.5 pt-1">
          <h3 className="display line-clamp-2 text-[19px] font-bold leading-[1.15] text-[var(--text)]">
            {book.title}
          </h3>
          <p className="mt-0.5 truncate text-[13px] text-[var(--text-dim)]">
            {book.authors.join(", ")}
          </p>
          {meta && (
            <p className="mt-1.5 truncate font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--text-faint)]">
              {meta}
            </p>
          )}
          {type && (
            <p className="mt-0.5 truncate font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent)]">
              {type}
            </p>
          )}
          <div className="relative mt-2 min-h-0 flex-1 overflow-hidden">
            {text && (
              <p className="text-[13.5px] leading-snug text-[var(--text)]/90">
                {text}
              </p>
            )}
            <span className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-[linear-gradient(to_top,var(--panel),transparent)]" />
          </div>
          <div className="mt-2 flex shrink-0 items-center gap-2">
            <button
              type="button"
              tabIndex={focused ? 0 : -1}
              onClick={(e) => {
                e.stopPropagation();
                onInfo();
              }}
              className="h-10 rounded-2xl border border-[var(--line-strong)] px-3.5 font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-dim)]"
            >
              More
            </button>
            {!disabled && (
              <button
                type="button"
                tabIndex={focused ? 0 : -1}
                aria-pressed={selected}
                aria-label={
                  selected ? `Remove ${book.title}` : `Pick ${book.title}`
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onPick();
                }}
                className={`flex h-10 flex-1 items-center justify-center gap-1.5 rounded-2xl text-sm font-bold transition ${
                  selected
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "border border-[var(--accent)] text-[var(--accent)]"
                }`}
              >
                {selected ? (
                  <>
                    <Check aria-hidden className="h-4 w-4" /> Pick {pick + 1}
                  </>
                ) : (
                  <>
                    <Plus aria-hidden className="h-4 w-4" /> Pick
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

/** 15 stops: where you are, your picks (numbered), what's ruled out. */
export function Scrubber({
  books,
  index,
  picks,
  known,
  onJump,
}: {
  books: ReadonlyArray<BoardBook>;
  index: number;
  picks: ReadonlyMap<number, number>;
  known: ReadonlyMap<number, boolean>;
  onJump: (i: number) => void;
}) {
  return (
    <div
      className="flex items-center justify-center"
      aria-label="Jump to a book"
    >
      {books.map((b, i) => {
        const pick = picks.get(b.id);
        const here = i === index;
        const out = known.get(b.id) === false;
        return (
          <button
            key={b.id}
            type="button"
            onClick={() => onJump(i)}
            aria-label={`Go to ${b.title}${pick !== undefined ? ` (pick ${pick + 1})` : ""}`}
            aria-current={here ? "true" : undefined}
            className="grid h-8 w-[22px] place-items-center"
          >
            {pick !== undefined ? (
              <span
                className={`grid h-[18px] w-[18px] place-items-center rounded-full bg-[var(--accent)] font-mono text-[10px] font-black text-[var(--on-accent)] ${here ? "ring-2 ring-white/80 ring-offset-2 ring-offset-[var(--bg)]" : ""}`}
              >
                {pick + 1}
              </span>
            ) : (
              <span
                className={`block rounded-full transition-all duration-200 ${
                  here
                    ? "h-2 w-5 bg-[var(--text)]"
                    : out
                      ? "h-1.5 w-1.5 bg-[var(--line)]"
                      : "h-1.5 w-1.5 bg-[var(--text-faint)]"
                }`}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
