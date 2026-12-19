import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight, Lock } from "lucide-react";
import type { PanInfo } from "motion/react";
import type { WordClue } from "@/lib/puzzle/types";

/**
 * Clues as a stack of cards. One card is in front; swipe (or tap the arrows
 * or dots) to move through the ones you've unlocked. Locked clues sit at the
 * back of the stack face down. When a miss unlocks a new clue, the deck
 * jumps to it, so the layout never shifts: new information arrives as a
 * new card on top.
 */
export function ClueDeck({
  clues,
  total,
  over,
}: {
  clues: ReadonlyArray<WordClue>;
  total: number;
  over: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(Math.max(0, clues.length - 1));
  const [dir, setDir] = useState(1);

  // A newly unlocked clue comes to the front.
  useEffect(() => {
    setDir(1);
    setIndex(Math.max(0, clues.length - 1));
  }, [clues.length]);

  const count = over ? clues.length : total;
  function go(next: number) {
    if (next < 0 || next >= clues.length) return;
    setDir(next > index ? 1 : -1);
    setIndex(next);
  }
  function onDragEnd(_: unknown, info: PanInfo) {
    if (info.offset.x < -50 || info.velocity.x < -400) go(index + 1);
    else if (info.offset.x > 50 || info.velocity.x > 400) go(index - 1);
  }

  const clue = clues[index];
  const behind = Math.min(2, count - index - 1);

  return (
    <section aria-label="Clues" aria-roledescription="card stack">
      <div className="relative mx-auto h-[132px] max-w-md">
        {/* The rest of the stack, peeking out behind the front card. */}
        {Array.from({ length: behind }, (_, k) => {
          const n = index + behind - k;
          const locked = n >= clues.length;
          return (
            <div
              key={`back-${n}`}
              aria-hidden
              className="absolute inset-x-0 top-0 h-[118px] rounded-3xl border border-[var(--line-strong)] bg-[var(--panel-2)]"
              style={{
                transform: `translateY(${(behind - k) * 8}px) scale(${1 - (behind - k) * 0.04})`,
                opacity: locked ? 0.55 : 0.8,
              }}
            />
          );
        })}
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          {clue && (
            <motion.article
              key={index}
              custom={dir}
              drag={reduceMotion ? false : "x"}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.5}
              onDragEnd={onDragEnd}
              initial={
                reduceMotion
                  ? false
                  : { opacity: 0, x: dir * 120, rotate: dir * 4 }
              }
              animate={{ opacity: 1, x: 0, rotate: 0 }}
              exit={
                reduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, x: dir * -120, rotate: dir * -4 }
              }
              transition={{ type: "spring", stiffness: 380, damping: 32 }}
              className="panel absolute inset-x-0 top-0 flex h-[118px] cursor-grab touch-pan-y flex-col rounded-3xl px-5 py-3 active:cursor-grabbing"
              aria-label={`Clue ${index + 1} of ${count}: ${clue.label}`}
            >
              <div className="flex items-center justify-between">
                <span className="eyebrow">{clue.label}</span>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                  {index + 1} / {count}
                </span>
              </div>
              <p className="mt-1.5 line-clamp-3 text-[16px] leading-snug text-[var(--text)]">
                {clue.text}
              </p>
            </motion.article>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-1 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => go(index - 1)}
          disabled={index === 0}
          aria-label="Previous clue"
          className="grid h-8 w-8 place-items-center rounded-full border border-[var(--line)] text-[var(--text-dim)] disabled:opacity-30"
        >
          <ChevronLeft aria-hidden className="h-4 w-4" />
        </button>
        <div
          className="flex items-center gap-1.5"
          role="tablist"
          aria-label="Clue cards"
        >
          {Array.from({ length: count }, (_, n) => {
            const locked = n >= clues.length;
            return locked ? (
              <span
                key={n}
                aria-label={`Clue ${n + 1} locked`}
                className="text-[var(--text-faint)]"
              >
                <Lock aria-hidden className="h-3 w-3" />
              </span>
            ) : (
              <button
                key={n}
                type="button"
                role="tab"
                aria-selected={n === index}
                aria-label={`Clue ${n + 1}`}
                onClick={() => go(n)}
                className={`h-2 rounded-full transition-all ${n === index ? "w-5 bg-[var(--accent)]" : "w-2 bg-[var(--line-strong)]"}`}
              />
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => go(index + 1)}
          disabled={index >= clues.length - 1}
          aria-label="Next clue"
          className="grid h-8 w-8 place-items-center rounded-full border border-[var(--line)] text-[var(--text-dim)] disabled:opacity-30"
        >
          <ChevronRight aria-hidden className="h-4 w-4" />
        </button>
      </div>
      {!over && clues.length < total && (
        <p className="mt-1 text-center font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
          A wrong guess unlocks the next card
        </p>
      )}
    </section>
  );
}
