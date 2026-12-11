import { useEffect, useMemo, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useAnimationControls,
  useMotionValue,
  useTransform,
} from "motion/react";
import { Link } from "@tanstack/react-router";
import { Card, CardBack } from "./Card";
import type { ReactNode, PointerEvent as ReactPointerEvent } from "react";
import type { CardData, Rarity } from "@/lib/cards/types";
import type { PullCallout } from "@/lib/cards/reveal";
import { Booster, boosterTitle } from "@/components/Booster";
import { RARITIES_DESC, RARITY_STYLES } from "@/lib/cards/style";
import { pullCallout, revealOrder } from "@/lib/cards/reveal";
import { useReducedMotionPref } from "@/lib/ui/holo-tilt";

export interface PackRipProps {
  /** The pulled cards, in pull order (what the server records). */
  cards: ReadonlyArray<CardData>;
  packName: string;
  /** Pack slug — palette fallback when genre tags are missing. */
  packSlug?: string | null;
  /** Pack genre tags; the first drives the booster palette. */
  packGenreTags?: ReadonlyArray<string> | null;
  /** Optional bespoke pack art for the booster face. */
  packCoverImageUrl?: string | null;
  /** A few covers from the pack's pool for the booster art (never the pull). */
  packCovers?: ReadonlyArray<string | null>;
  /** Per-card duplicate flags, aligned with `cards`. */
  duplicates?: ReadonlyArray<boolean>;
  /** Shards refunded per duplicate, for the badge on dupes. */
  shardsPerDupe?: number;
  /** Called once every card has been revealed (commits the rip). */
  onComplete?: () => void;
  /** Called when the user taps "Rip another" on the summary. */
  onRipAnother?: () => void;
  /** Optional node on the summary (shard net, save errors). */
  summary?: ReactNode;
}

type Phase = "idle" | "tearing" | "revealing" | "done";

// The tear strip sits on the top crimp. Dragging horizontally through the
// band advances the tear; release past the threshold commits.
const TEAR_STRIP_TOP_PCT = 0.09;
const TEAR_STRIP_BAND_PCT = 0.09;
const TEAR_COMMIT_THRESHOLD = 0.8;

const CALLOUT_TEXT: Record<Exclude<PullCallout, null>, string> = {
  mythic: "Mythic pull!",
  holo: "Holo foil pull!",
  rare: "Rare pull!",
};

const BURST_COLOR: Record<Rarity, string> = {
  common: "rgba(183, 140, 255, 0.22)",
  uncommon: "rgba(61, 224, 165, 0.28)",
  rare: "rgba(255, 201, 61, 0.38)",
  foil: "rgba(183, 140, 255, 0.5)",
  legendary: "rgba(255, 122, 69, 0.55)",
};

function buzz(pattern: number | Array<number>) {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    navigator.vibrate?.(pattern);
  }
}

/**
 * The pack-rip experience. Lives inside a `.viewport-stage`: the component
 * fills its parent column and never scrolls the page.
 *
 *   idle      → a live booster. Swipe across the top crimp (or press "Tear it
 *               open" / Enter) to rip.
 *   tearing   → the crimp strip flies off, the pouch drops away behind a light
 *               burst, five face-down cards rise out in a fan.
 *   revealing → one card at a time, most common first and rarest last, so the
 *               pack builds. A rare-or-better card's back glows its tier color
 *               before you flip it. Rare+ reveals get a burst and a callout;
 *               Holo Foil and Mythic add a short shake and a haptic.
 *   done      → the whole pull, a rarity tally, and the shard net.
 *
 * Reduced motion keeps every step and every piece of information but drops
 * the shake, the rays, the idle float and the springy flips.
 */
export function PackRip({
  cards,
  packName,
  packSlug,
  packGenreTags,
  packCoverImageUrl,
  packCovers = [],
  duplicates = [],
  shardsPerDupe = 0,
  onComplete,
  onRipAnother,
  summary,
}: PackRipProps) {
  const reduceMotion = useReducedMotionPref();
  const [phase, setPhase] = useState<Phase>("idle");
  const order = useMemo(() => revealOrder(cards), [cards]);
  // Position in `order` of the card on stage, and whether it's face-up.
  const [step, setStep] = useState(0);
  const [faceUp, setFaceUp] = useState(false);
  const stageControls = useAnimationControls();
  const completedRef = useRef(false);

  // Warm the cache with every cover the moment the pack mounts so nothing
  // fades in mid-reveal.
  useEffect(() => {
    if (typeof window === "undefined") return;
    for (const card of cards) {
      const img = new Image();
      img.decoding = "async";
      img.src = card.coverUrl;
    }
  }, [cards]);

  const currentIndex = order[step] ?? 0;
  const current = cards[currentIndex];
  const callout = faceUp && current ? pullCallout(current.rarity) : null;

  function finish() {
    setPhase("done");
    if (!completedRef.current) {
      completedRef.current = true;
      onComplete?.();
    }
  }

  function tear() {
    if (phase !== "idle") return;
    if (!reduceMotion) buzz(14);
    setPhase("tearing");
    window.setTimeout(() => setPhase("revealing"), reduceMotion ? 50 : 1250);
  }

  function flip() {
    if (!current || faceUp) return;
    setFaceUp(true);
    const c = pullCallout(current.rarity);
    if (!reduceMotion && (c === "mythic" || c === "holo")) {
      buzz(c === "mythic" ? [20, 40, 30] : 18);
      void stageControls.start({
        x: [0, -9, 9, -6, 6, -2, 0],
        transition: { duration: 0.45, delay: 0.18 },
      });
    }
  }

  function advance() {
    if (!faceUp) return flip();
    if (step >= order.length - 1) return finish();
    setFaceUp(false);
    setStep((s) => s + 1);
  }

  function reset() {
    completedRef.current = false;
    setStep(0);
    setFaceUp(false);
    setPhase("idle");
    onRipAnother?.();
  }

  // ── idle / tearing ───────────────────────────────────────────────────
  if (phase === "idle" || phase === "tearing") {
    const tearing = phase === "tearing";
    return (
      <div className="relative flex min-h-0 flex-1 flex-col items-center gap-4 overflow-hidden px-4 pb-5">
        <Burst
          color={BURST_COLOR.foil}
          visible={tearing}
          reduceMotion={reduceMotion}
        />
        <div className="card-stage relative">
          <div className="card-fit relative">
            <AnimatePresence>
              {!tearing && (
                <TearableBooster
                  key="booster"
                  packName={packName}
                  packSlug={packSlug}
                  packGenreTags={packGenreTags}
                  packCoverImageUrl={packCoverImageUrl}
                  packCovers={packCovers}
                  reduceMotion={reduceMotion}
                  onTear={tear}
                />
              )}
            </AnimatePresence>
            {tearing && (
              <TearSequence
                packName={packName}
                packSlug={packSlug}
                packGenreTags={packGenreTags}
                packCoverImageUrl={packCoverImageUrl}
                packCovers={packCovers}
                count={cards.length}
                reduceMotion={reduceMotion}
              />
            )}
          </div>
        </div>
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={tear}
            disabled={tearing}
            className="btn-primary w-full max-w-[320px] rounded-2xl px-8 text-sm sm:w-auto"
          >
            Tear it open
          </button>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
            or swipe across the top crimp
          </p>
        </div>
      </div>
    );
  }

  // ── done ─────────────────────────────────────────────────────────────
  if (phase === "done") {
    const best = cards[order[order.length - 1] ?? 0];
    const bestCallout = best ? pullCallout(best.rarity) : null;
    const tally = RARITIES_DESC.map(
      (r) => [r, cards.filter((c) => c.rarity === r).length] as const,
    ).filter(([, n]) => n > 0);
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4">
        <div className="text-center">
          <p className="eyebrow">{boosterTitle(packName)} · pack opened</p>
          <h2
            className={`display mt-2 text-2xl font-black sm:text-4xl ${bestCallout ? calloutClass(bestCallout) : "text-[var(--text)]"}`}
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
          {summary && <div className="mt-3">{summary}</div>}
        </div>
        {/* Internal scroll keeps the page itself locked. */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <ul className="mx-auto grid max-w-5xl grid-cols-2 justify-items-center gap-x-3 gap-y-6 pb-3 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-5">
            {order.map((i, pos) => {
              const card = cards[i]!;
              return (
                <motion.li
                  key={`${card.id}-${i}`}
                  className="relative w-full max-w-[220px] pt-3"
                  initial={reduceMotion ? false : { opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: reduceMotion ? 0 : pos * 0.06 }}
                >
                  {duplicates[i] && <DupeBadge shards={shardsPerDupe} />}
                  <Card
                    card={card}
                    className="w-full"
                    detailHref={`/book/${card.id}`}
                  />
                </motion.li>
              );
            })}
          </ul>
        </div>
        <div className="flex flex-col items-center justify-center gap-2 sm:flex-row">
          <button
            type="button"
            onClick={reset}
            className="btn-primary w-full max-w-[320px] rounded-2xl px-8 text-sm sm:w-auto"
          >
            Rip another
          </button>
          <Link
            to="/library/collection"
            className="btn-secondary w-full max-w-[320px] rounded-2xl px-8 text-sm sm:w-auto"
          >
            Open binder
          </Link>
        </div>
      </div>
    );
  }

  // ── revealing ────────────────────────────────────────────────────────
  const tell = current && !faceUp ? current.rarity : null;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col items-center gap-3 overflow-hidden px-4 pb-4">
      <Burst
        color={current ? BURST_COLOR[current.rarity] : BURST_COLOR.common}
        visible={faceUp && callout !== null}
        reduceMotion={reduceMotion}
      />

      <div
        className="relative z-10 flex h-14 items-center justify-center text-center sm:h-16"
        aria-live="polite"
      >
        <AnimatePresence mode="wait">
          {callout ? (
            <motion.p
              key={`callout-${step}`}
              className={`display text-2xl font-black sm:text-4xl ${calloutClass(callout)}`}
              initial={
                reduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, scale: 0.6, y: 10 }
              }
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{
                type: "spring",
                stiffness: 320,
                damping: 18,
                delay: reduceMotion ? 0 : 0.2,
              }}
            >
              {CALLOUT_TEXT[callout]}
            </motion.p>
          ) : (
            <motion.p
              key={`count-${step}`}
              className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-dim)]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              Card {step + 1} of {order.length}
              {current && faceUp
                ? ` · ${RARITY_STYLES[current.rarity].label}`
                : ""}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <motion.div className="card-stage relative z-10" animate={stageControls}>
        <AnimatePresence mode="popLayout" initial={false}>
          {current && (
            <motion.div
              key={`${current.id}-${currentIndex}`}
              className="card-fit relative cursor-pointer"
              initial={
                reduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 60, scale: 0.9 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                reduceMotion
                  ? { opacity: 0 }
                  : {
                      opacity: 0,
                      x: -140,
                      y: -40,
                      rotate: -10,
                      scale: 0.7,
                      transition: { duration: 0.3 },
                    }
              }
              transition={{ type: "spring", stiffness: 240, damping: 24 }}
              drag={reduceMotion ? false : "x"}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.35}
              onDragEnd={(_, info) => {
                if (
                  Math.abs(info.offset.x) > 90 ||
                  Math.abs(info.velocity.x) > 500
                )
                  advance();
              }}
              onClick={advance}
            >
              {duplicates[currentIndex] && faceUp && (
                <DupeBadge shards={shardsPerDupe} />
              )}
              <div className="relative h-full w-full [perspective:1200px]">
                <motion.div
                  className="relative h-full w-full [transform-style:preserve-3d]"
                  initial={false}
                  animate={{ rotateY: faceUp ? 0 : 180 }}
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 160, damping: 17, mass: 1 }
                  }
                >
                  <div className="absolute inset-0 [backface-visibility:hidden]">
                    <Card
                      card={current}
                      live
                      flippable={false}
                      className="w-full"
                    />
                  </div>
                  <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                    <TellGlow rarity={tell} reduceMotion={reduceMotion} />
                    <CardBack />
                  </div>
                </motion.div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Revealed tray — small gems for the cards already turned. */}
      <ol
        className="relative z-10 flex items-center gap-1.5"
        aria-label="Reveal progress"
      >
        {order.map((i, pos) => {
          const done = pos < step || (pos === step && faceUp);
          return (
            <li
              key={`${cards[i]!.id}-${i}`}
              className={`grid h-7 w-5 place-items-center rounded-md border ${
                pos === step ? "border-[var(--text)]" : "border-[var(--line)]"
              } bg-[var(--panel)]`}
            >
              {done ? (
                <span
                  className={`${RARITY_STYLES[cards[i]!.rarity].gem} !h-2 !w-2`}
                  aria-label={RARITY_STYLES[cards[i]!.rarity].label}
                />
              ) : (
                <span className="sr-only">face down</span>
              )}
            </li>
          );
        })}
      </ol>

      <div className="relative z-10 flex w-full flex-col items-center gap-2 sm:flex-row sm:justify-center">
        <button
          type="button"
          onClick={advance}
          autoFocus
          className="btn-primary w-full max-w-[320px] rounded-2xl px-8 text-sm sm:w-auto"
        >
          {!faceUp
            ? "Flip"
            : step >= order.length - 1
              ? "See your pull"
              : "Next card"}
        </button>
        <button
          type="button"
          onClick={finish}
          className="rounded-2xl px-4 py-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)] hover:text-[var(--text)]"
        >
          Reveal all
        </button>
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

function DupeBadge({ shards }: { shards: number }) {
  return (
    <span className="absolute top-0 left-1/2 z-30 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-[var(--accent)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--on-accent)] shadow-md">
      Dupe{shards > 0 ? ` +${shards} ◆` : ""}
    </span>
  );
}

/** Rarity "tell": a colored halo behind a face-down rare-or-better card. */
function TellGlow({
  rarity,
  reduceMotion,
}: {
  rarity: Rarity | null;
  reduceMotion: boolean;
}) {
  if (!rarity || rarity === "common" || rarity === "uncommon") return null;
  const color =
    rarity === "legendary"
      ? "var(--rarity-legendary)"
      : rarity === "foil"
        ? "var(--rarity-foil)"
        : "var(--rarity-rare)";
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute -inset-3 rounded-[2rem]"
      style={{ boxShadow: `0 0 40px 6px ${color}` }}
      animate={
        reduceMotion ? { opacity: 0.8 } : { opacity: [0.35, 0.95, 0.35] }
      }
      transition={
        reduceMotion
          ? undefined
          : { duration: 1.4, repeat: Infinity, ease: "easeInOut" }
      }
    />
  );
}

/** Light burst behind the stage: a radial core plus slow rotating rays. */
function Burst({
  color,
  visible,
  reduceMotion,
}: {
  color: string;
  visible: boolean;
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
                maskImage: "radial-gradient(circle, #000 6%, transparent 52%)",
                WebkitMaskImage:
                  "radial-gradient(circle, #000 6%, transparent 52%)",
              }}
              animate={{ rotate: 360 }}
              transition={{ duration: 40, repeat: Infinity, ease: "linear" }}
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

interface BoosterArtProps {
  packName: string;
  packSlug?: string | null;
  packGenreTags?: ReadonlyArray<string> | null;
  packCoverImageUrl?: string | null;
  packCovers: ReadonlyArray<string | null>;
}

/** Five card backs fanning up out of a pouch that drops away. */
function TearSequence({
  count,
  reduceMotion,
  ...art
}: BoosterArtProps & { count: number; reduceMotion: boolean }) {
  const spread = [-22, -11, 0, 11, 22];
  return (
    <div className="absolute inset-0">
      {/* Torn crimp strip flying off */}
      {!reduceMotion && (
        <motion.div
          aria-hidden
          className="absolute inset-x-0 top-0 z-30 h-[9%] overflow-hidden"
          initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
          animate={{ x: 220, y: -160, rotate: 38, opacity: 0 }}
          transition={{ duration: 0.75, ease: [0.2, 0.7, 0.3, 1] }}
        >
          <div className="h-[1100%]">
            <Booster
              name={boosterTitle(art.packName)}
              slug={art.packSlug}
              genreTags={art.packGenreTags}
              covers={art.packCovers}
              coverImageUrl={art.packCoverImageUrl}
            />
          </div>
        </motion.div>
      )}
      {/* Pouch body dropping away */}
      <motion.div
        aria-hidden
        className="absolute inset-0 z-20 [clip-path:inset(9%_0_0_0)]"
        initial={{ y: 0, opacity: 1 }}
        animate={{ y: reduceMotion ? 0 : "55%", opacity: 0 }}
        transition={{
          duration: reduceMotion ? 0.05 : 0.8,
          delay: reduceMotion ? 0 : 0.3,
          ease: "easeIn",
        }}
      >
        <Booster
          name={boosterTitle(art.packName)}
          slug={art.packSlug}
          genreTags={art.packGenreTags}
          covers={art.packCovers}
          coverImageUrl={art.packCoverImageUrl}
        />
      </motion.div>
      {/* Card backs rising into a fan */}
      {Array.from({ length: count }, (_, i) => (
        <motion.div
          key={i}
          aria-hidden
          className="absolute inset-x-[12%] top-[10%] z-10"
          style={{ transformOrigin: "50% 140%" }}
          initial={{ y: "30%", rotate: 0, opacity: 0 }}
          animate={
            reduceMotion
              ? { y: 0, rotate: 0, opacity: 1 }
              : { y: "-4%", rotate: spread[i] ?? 0, opacity: 1 }
          }
          transition={
            reduceMotion
              ? { duration: 0.05 }
              : {
                  type: "spring",
                  stiffness: 200,
                  damping: 18,
                  delay: 0.38 + i * 0.07,
                }
          }
        >
          <CardBack />
        </motion.div>
      ))}
    </div>
  );
}

/**
 * The interactive sealed booster. Dragging horizontally across the top crimp
 * tears it; the tear only advances while the pointer is inside the strip, so
 * a drag through the middle of the pack is a no-op — the physical metaphor.
 * Enter/Space also tear (and the page has an explicit button).
 */
function TearableBooster({
  onTear,
  reduceMotion,
  ...art
}: BoosterArtProps & { onTear: () => void; reduceMotion: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const progress = useMotionValue(0);
  const tornWidth = useTransform(progress, (p) => `${Math.min(p, 1) * 100}%`);
  const [dragging, setDragging] = useState(false);
  const pointerIdRef = useRef<number | null>(null);
  const originRef = useRef<"left" | "right">("left");
  const buzzedRef = useRef(false);

  const inStrip = (yPct: number) =>
    Math.abs(yPct - TEAR_STRIP_TOP_PCT) <= TEAR_STRIP_BAND_PCT;

  function locate(e: ReactPointerEvent<HTMLDivElement>) {
    const r = ref.current!.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / r.width,
      y: (e.clientY - r.top) / r.height,
    };
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!ref.current) return;
    const { x, y } = locate(e);
    if (!inStrip(y)) return;
    pointerIdRef.current = e.pointerId;
    originRef.current = x < 0.5 ? "left" : "right";
    buzzedRef.current = false;
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (pointerIdRef.current !== e.pointerId || !ref.current) return;
    const { x, y } = locate(e);
    if (!inStrip(y)) return;
    const traveled = originRef.current === "left" ? x : 1 - x;
    const clamped = Math.max(0, Math.min(1, traveled));
    if (clamped > progress.get()) {
      progress.set(clamped);
      if (!buzzedRef.current && clamped >= TEAR_COMMIT_THRESHOLD) {
        buzzedRef.current = true;
        if (!reduceMotion) buzz(10);
      }
    }
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (pointerIdRef.current !== e.pointerId) return;
    pointerIdRef.current = null;
    setDragging(false);
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if (progress.get() >= TEAR_COMMIT_THRESHOLD) {
      progress.set(1);
      onTear();
    } else {
      progress.set(0);
    }
  }

  return (
    <motion.div
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label={`Rip ${art.packName}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onTear();
        }
      }}
      className="relative h-full w-full touch-none select-none rounded-[1rem]"
      initial={{ opacity: 0, scale: 0.94 }}
      animate={
        reduceMotion || dragging
          ? { opacity: 1, scale: 1, y: 0, rotate: 0 }
          : { opacity: 1, scale: 1, y: [0, -6, 0], rotate: [-1.2, 1.2, -1.2] }
      }
      exit={{ opacity: 0 }}
      transition={
        reduceMotion || dragging
          ? { duration: 0.2 }
          : {
              opacity: { duration: 0.3 },
              scale: { duration: 0.3 },
              y: { duration: 4, repeat: Infinity, ease: "easeInOut" },
              rotate: { duration: 4, repeat: Infinity, ease: "easeInOut" },
            }
      }
    >
      <Booster
        name={boosterTitle(art.packName)}
        slug={art.packSlug}
        genreTags={art.packGenreTags}
        covers={art.packCovers}
        coverImageUrl={art.packCoverImageUrl}
        live
        className="h-full w-full"
      />
      {/* Forgiving hit zone for the tear: spans past the booster's sides
          (people start the swipe at or beyond the edge, and the floating
          booster is slightly rotated) at the strip's height. Events bubble
          to the handlers on this element. */}
      <div
        aria-hidden
        className="absolute -inset-x-10 z-10 cursor-grab active:cursor-grabbing"
        style={{
          top: `${Math.max(0, TEAR_STRIP_TOP_PCT - TEAR_STRIP_BAND_PCT) * 100}%`,
          height: `${TEAR_STRIP_BAND_PCT * 2 * 100}%`,
        }}
      />
      {/* Tear line: a hint notch at rest; a glowing seam that follows the
          finger while dragging. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 flex h-3 items-center"
        style={{
          top: `${TEAR_STRIP_TOP_PCT * 100}%`,
          transform: "translateY(-50%)",
        }}
      >
        <motion.div
          className="absolute left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-white/70"
          animate={{ opacity: dragging ? 0 : 1 }}
        />
        <motion.div
          className="absolute inset-y-0 flex items-center"
          style={{ width: tornWidth, [originRef.current]: 0 }}
          animate={{ opacity: dragging ? 1 : 0 }}
          transition={{ duration: 0.1 }}
        >
          <div className="h-[3px] w-full rounded-full bg-[var(--accent)] shadow-[0_0_12px_2px_var(--accent)]" />
        </motion.div>
      </div>
    </motion.div>
  );
}
