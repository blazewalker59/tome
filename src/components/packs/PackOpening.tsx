import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useAnimationControls } from "motion/react";
import { Link } from "@tanstack/react-router";
import { Pack3D } from "./Pack3D";
import { PackCss } from "./PackCss";
import { PackReveal, RARITY_GLOW } from "./PackReveal";
import type { ReactNode } from "react";
import type { CardData, Rarity } from "@/lib/cards/types";
import type { PullCallout } from "@/lib/cards/reveal";
import type { OpeningEvent, OpeningState, Renderer } from "@/lib/packs/opening";
import type { PackKind } from "@/db/schema";
import { Card } from "@/components/cards/Card";
import { RARITIES_DESC, RARITY_STYLES } from "@/lib/cards/style";
import { pullCallout, revealOrder } from "@/lib/cards/reveal";
import {
  INITIAL,
  chooseRenderer,
  probeWebGL,
  reduce,
} from "@/lib/packs/opening";
import { useReducedMotionPref } from "@/lib/ui/holo-tilt";
import { useImmersive } from "@/lib/ui/immersive";

const CALLOUT_TEXT: Record<Exclude<PullCallout, null>, string> = {
  mythic: "Mythic pull!",
  holo: "Holo foil pull!",
  rare: "Rare pull!",
};

const GL_LOST_KEY = "tome:pack-gl-lost";

export interface PackOpeningProps {
  /** The pulled cards, in pull order (what the server recorded). */
  cards: ReadonlyArray<CardData>;
  kind: PackKind;
  /** "Puzzle", "Daily", "First Edition". */
  title: string;
  /** Called once, when the summary is reached. */
  onComplete?: () => void;
  next?: { label: string; onClick: () => void };
  summary?: ReactNode;
}

/**
 * Opening a pack: sealed → tear → cards slide out → one-by-one reveal →
 * summary. The 3D booster (three.js, lazy) when the device can run it well;
 * the CSS pack otherwise or under reduced motion. Both drive the same state
 * machine (`src/lib/packs/opening.ts`) and hand off to the same DOM reveal.
 * The tab bar steps aside until the summary.
 */
export function PackOpening({
  cards,
  kind,
  title,
  onComplete,
  next,
  summary,
}: PackOpeningProps) {
  const reduceMotion = useReducedMotionPref();
  const ordered = useMemo(
    () => revealOrder(cards).map((i) => cards[i]!),
    [cards],
  );
  const [state, setState] = useState<OpeningState>(INITIAL);
  const dispatch = useCallback(
    (e: OpeningEvent) => setState((s) => reduce(s, e, cards.length)),
    [cards.length],
  );
  const [renderer, setRenderer] = useState<Renderer | null>(null);
  const [glReady, setGlReady] = useState(false);
  // The canvas stays mounted through the hand-off (fading under the DOM
  // stack), then goes; it must never unmount and remount in between.
  const [glDone, setGlDone] = useState(false);
  const [standby, setStandby] = useState(false);
  const stage = useAnimationControls();
  const completed = useRef(false);

  useImmersive(state.phase !== "done");

  useEffect(() => {
    let lost = false;
    try {
      lost = sessionStorage.getItem(GL_LOST_KEY) === "1";
    } catch {
      /* private mode */
    }
    const conn = (navigator as { connection?: { saveData?: boolean } })
      .connection;
    setRenderer(
      chooseRenderer({
        webgl: probeWebGL(),
        reducedMotion: reduceMotion,
        contextLost: lost,
        saveData: Boolean(conn?.saveData),
      }),
    );
  }, [reduceMotion]);

  // Mount the reveal (invisibly) once the pack is up and idle, so the
  // hand-off from the pack doesn't drop a frame mounting the cards.
  useEffect(() => {
    if (!renderer) return;
    const t = window.setTimeout(() => setStandby(true), 700);
    return () => window.clearTimeout(t);
  }, [renderer]);

  // The 3D pack has a few seconds to show up before the CSS pack takes over.
  useEffect(() => {
    if (renderer !== "webgl" || glReady) return;
    const t = window.setTimeout(() => setRenderer("css"), 6000);
    return () => window.clearTimeout(t);
  }, [renderer, glReady]);

  const sealedish =
    state.phase === "sealed" ||
    state.phase === "tearing" ||
    state.phase === "torn";
  useEffect(() => {
    if (sealedish || glDone) return;
    const t = window.setTimeout(() => setGlDone(true), 260);
    return () => window.clearTimeout(t);
  }, [sealedish, glDone]);

  useEffect(() => {
    if (state.phase === "done" && !completed.current) {
      completed.current = true;
      onComplete?.();
    }
  }, [state.phase, onComplete]);

  const onShake = useCallback(
    (r: Rarity) => {
      void stage.start({
        x:
          r === "legendary" ? [0, -12, 12, -8, 8, -3, 0] : [0, -6, 6, -3, 3, 0],
        transition: { duration: r === "legendary" ? 0.55 : 0.4 },
      });
    },
    [stage],
  );

  function failGL(reason: "load" | "lost") {
    if (reason === "lost") {
      try {
        sessionStorage.setItem(GL_LOST_KEY, "1");
      } catch {
        /* private mode */
      }
    }
    setRenderer("css");
  }

  if (state.phase === "done")
    return (
      <Summary
        cards={ordered}
        title={title}
        next={next}
        summary={summary}
        reduceMotion={reduceMotion}
      />
    );

  const revealing = state.phase === "revealing" ? state : null;
  const current = revealing ? ordered[revealing.step] : undefined;
  const callout =
    revealing?.faceUp && current ? pullCallout(current.rarity) : null;
  const glMounted = renderer === "webgl" && !glDone;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col items-center overflow-hidden px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <Burst
        color={current ? RARITY_GLOW[current.rarity] : RARITY_GLOW.foil}
        visible={Boolean(revealing?.faceUp && callout)}
        strong={current?.rarity === "legendary"}
        reduceMotion={reduceMotion}
      />

      {/* One line above the stage */}
      <div
        className="relative z-10 flex h-14 items-center justify-center text-center"
        aria-live="polite"
      >
        <AnimatePresence mode="wait">
          {!revealing ? (
            <motion.p
              key="pack"
              className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]"
              exit={{ opacity: 0 }}
            >
              {title} pack · {cards.length} cards
            </motion.p>
          ) : callout ? (
            <motion.p
              key={`callout-${revealing.step}`}
              className={`display font-black ${callout === "mythic" ? "text-3xl sm:text-5xl" : "text-2xl sm:text-4xl"} ${calloutClass(callout)}`}
              initial={
                reduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, scale: 0.5, y: 12 }
              }
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{
                type: "spring",
                stiffness: 320,
                damping: 16,
                delay: reduceMotion ? 0 : 0.15,
              }}
            >
              {CALLOUT_TEXT[callout]}
            </motion.p>
          ) : (
            <motion.p
              key={`count-${revealing.step}-${revealing.faceUp}`}
              className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-dim)]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              Card {revealing.step + 1} of {ordered.length}
              {current && revealing.faceUp
                ? ` · ${RARITY_STYLES[current.rarity].label}`
                : ""}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* The stage: the pack, then the cards, in the same box */}
      <motion.div className="card-stage relative z-10" animate={stage}>
        {sealedish && renderer === "css" && (
          <PackCss
            kind={kind}
            title={title}
            count={cards.length}
            state={state}
            dispatch={dispatch}
            reduceMotion={reduceMotion}
          />
        )}
        {sealedish && renderer === "webgl" && !glReady && (
          <PackCss
            kind={kind}
            title={title}
            count={cards.length}
            state={state}
            dispatch={dispatch}
            reduceMotion
            poster
          />
        )}
        {glMounted && (
          <div
            className={`absolute inset-0 transition-opacity duration-200 ${sealedish ? "" : "opacity-0"}`}
          >
            <Pack3D
              kind={kind}
              title={title}
              count={cards.length}
              state={state}
              dispatch={dispatch}
              onReady={() => setGlReady(true)}
              onFail={failGL}
            />
          </div>
        )}
        {(revealing || standby) && (
          <PackReveal
            standby={!revealing}
            cards={ordered}
            step={revealing?.step ?? 0}
            faceUp={revealing?.faceUp ?? false}
            onAdvance={() => dispatch({ type: "advance" })}
            reduceMotion={reduceMotion}
            onShake={onShake}
          />
        )}
        {/* Mythic flash */}
        <AnimatePresence>
          {revealing?.faceUp &&
            current?.rarity === "legendary" &&
            !reduceMotion && (
              <motion.div
                key={`flash-${revealing.step}`}
                aria-hidden
                className="pointer-events-none fixed inset-0 z-50 bg-white mix-blend-overlay"
                initial={{ opacity: 0.85 }}
                animate={{ opacity: 0 }}
                transition={{ duration: 0.7, ease: "easeOut" }}
              />
            )}
        </AnimatePresence>
      </motion.div>

      {/* Controls: same height in every phase so the stage never moves */}
      <div className="relative z-10 flex h-[124px] w-full flex-col items-center justify-end gap-2.5">
        {!revealing ? (
          <>
            <button
              type="button"
              onClick={() => dispatch({ type: "tearButton" })}
              disabled={state.phase === "torn"}
              className="btn-primary w-full max-w-[320px] rounded-2xl px-8 text-sm"
            >
              Tear it open
            </button>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-faint)]">
              or tear along the top seam
            </p>
          </>
        ) : (
          <>
            <ol
              className="flex items-center gap-1.5"
              aria-label="Reveal progress"
            >
              {ordered.map((c, pos) => {
                const shown =
                  pos < revealing.step ||
                  (pos === revealing.step && revealing.faceUp);
                return (
                  <li
                    key={`${c.id}-${pos}`}
                    className={`grid h-7 w-5 place-items-center rounded-md border ${
                      pos === revealing.step
                        ? "border-[var(--text)]"
                        : "border-[var(--line)]"
                    } bg-[var(--panel)]`}
                  >
                    {shown ? (
                      <span
                        className={`${RARITY_STYLES[c.rarity].gem} !h-2 !w-2`}
                        aria-label={RARITY_STYLES[c.rarity].label}
                      />
                    ) : (
                      <span className="sr-only">face down</span>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="flex w-full items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => dispatch({ type: "advance" })}
                autoFocus
                className="btn-primary w-full max-w-[240px] rounded-2xl px-6 text-sm"
              >
                {!revealing.faceUp
                  ? "Flip"
                  : revealing.step >= ordered.length - 1
                    ? "See your pull"
                    : "Next card"}
              </button>
              <button
                type="button"
                onClick={() => dispatch({ type: "revealAll" })}
                className="min-h-[44px] rounded-2xl px-3 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)] hover:text-[var(--text)]"
              >
                Reveal all
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function calloutClass(c: Exclude<PullCallout, null>): string {
  if (c === "mythic")
    return "bg-[image:var(--ember)] bg-clip-text text-transparent";
  if (c === "holo") return "text-holo";
  return "text-[var(--rarity-rare)]";
}

/** Light burst behind the stage: a radial core plus slow rotating rays. */
function Burst({
  color,
  visible,
  strong,
  reduceMotion,
}: {
  color: string;
  visible: boolean;
  strong: boolean;
  reduceMotion: boolean;
}) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.15 : 0.35 }}
        >
          {!reduceMotion && (
            <motion.div
              className="absolute left-1/2 top-1/2 h-[1400px] w-[1400px] -translate-x-1/2 -translate-y-1/2"
              style={{
                background: `repeating-conic-gradient(from 0deg, ${color} 0 3deg, transparent 3deg 9deg)`,
                maskImage: `radial-gradient(circle, #000 6%, transparent ${strong ? 62 : 50}%)`,
                WebkitMaskImage: `radial-gradient(circle, #000 6%, transparent ${strong ? 62 : 50}%)`,
              }}
              initial={{ scale: 0.6 }}
              animate={{ rotate: 360, scale: 1 }}
              transition={{
                rotate: {
                  duration: strong ? 24 : 40,
                  repeat: Infinity,
                  ease: "linear",
                },
                scale: { duration: 0.6, ease: "easeOut" },
              }}
            />
          )}
          <div
            className="absolute left-1/2 top-1/2 h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              background: `radial-gradient(circle, rgba(255,255,255,0.35), ${color} 30%, transparent 66%)`,
            }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Summary({
  cards,
  title,
  next,
  summary,
  reduceMotion,
}: {
  cards: ReadonlyArray<CardData>;
  title: string;
  next?: { label: string; onClick: () => void };
  summary?: ReactNode;
  reduceMotion: boolean;
}) {
  const best = cards[cards.length - 1];
  const bestCallout = best ? pullCallout(best.rarity) : null;
  const tally = RARITIES_DESC.map(
    (r) => [r, cards.filter((c) => c.rarity === r).length] as const,
  ).filter(([, n]) => n > 0);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
      <div className="text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]">
          {title} pack · opened
        </p>
        <h2
          className={`display mt-1.5 text-[1.9rem] font-black leading-none sm:text-4xl ${bestCallout ? calloutClass(bestCallout) : "text-[var(--text)]"}`}
        >
          {bestCallout
            ? `Best pull: ${RARITY_STYLES[best!.rarity].label}`
            : "Pack opened"}
        </h2>
        <ul
          className="mt-3 flex flex-wrap items-center justify-center gap-2"
          aria-label="Rarity tally"
        >
          {tally.map(([r, n]) => (
            <li
              key={r}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 font-mono text-xs"
            >
              <span className={RARITY_STYLES[r].gem} aria-hidden />
              {n} {RARITY_STYLES[r].label}
            </li>
          ))}
        </ul>
        {cards.length === 0 && (
          <p className="mx-auto mt-3 max-w-[18rem] text-sm text-[var(--text-dim)]">
            Nothing new this time: you already have every book this pack could
            hold.
          </p>
        )}
        {summary && <div className="mt-3">{summary}</div>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <ul className="mx-auto flex max-w-5xl flex-wrap justify-center gap-x-3 gap-y-5 pb-3">
          {[...cards].reverse().map((card, pos) => (
            <motion.li
              key={`${card.id}-${pos}`}
              className="relative w-[calc(50%-0.4rem)] max-w-[200px] pt-2"
              initial={
                reduceMotion ? false : { opacity: 0, y: 24, scale: 0.92 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{
                delay: reduceMotion ? 0 : pos * 0.07,
                type: "spring",
                stiffness: 260,
                damping: 22,
              }}
            >
              <Card
                card={card}
                className="w-full"
                detailHref={`/card/${card.id}`}
              />
            </motion.li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col items-center justify-center gap-2 sm:flex-row">
        {next && (
          <button
            type="button"
            onClick={next.onClick}
            className="btn-primary w-full max-w-[320px] rounded-2xl px-8 text-sm sm:w-auto"
          >
            {next.label}
          </button>
        )}
        <Link
          to="/binder"
          className={`${next ? "btn-secondary" : "btn-primary"} w-full max-w-[320px] rounded-2xl px-8 text-sm sm:w-auto`}
        >
          Open binder
        </Link>
      </div>
    </div>
  );
}
