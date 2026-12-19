import { useEffect, useMemo, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useAnimationControls,
  useMotionValue,
  useTransform,
} from "motion/react";
import type { PanInfo } from "motion/react";
import type { CardData, Rarity } from "@/lib/cards/types";
import { Card, CardBack } from "@/components/cards/Card";
import { STACK } from "@/lib/packs/opening";
import { haptic } from "@/lib/ui/haptics";

/** Card colours for glows, flashes and sparks. */
export const RARITY_GLOW: Record<Rarity, string> = {
  common: "rgba(183,140,255,0.22)",
  uncommon: "rgba(61,224,165,0.3)",
  rare: "rgba(255,201,61,0.45)",
  foil: "rgba(183,140,255,0.6)",
  legendary: "rgba(255,122,69,0.7)",
};

const SPARK: Record<Rarity, Array<string>> = {
  common: [],
  uncommon: [],
  rare: ["#ffc93d", "#fff1b8"],
  foil: ["#7cf5ff", "#b78cff", "#ff8ad8", "#ffe14d"],
  legendary: ["#ff3d6e", "#ff8a3d", "#ffe14d", "#fff"],
};

const big = (r: Rarity) => r === "foil" || r === "legendary";

/**
 * One card at a time from a face-down stack. Tap or swipe a face-down card
 * to flip it (it turns the way you swiped); tap or throw a face-up card to
 * send it off with your momentum, and the next one springs up. Rarer cards
 * get a bigger moment: a glint (Rare), a holo sweep and sparks (Holo Foil),
 * and for a Mythic a shiver before the turn, a flash, embers and a kick.
 *
 * The stack's geometry matches `STACK`, which the 3D pack settles into, so
 * the hand-off from the canvas is seamless.
 */
export function PackReveal({
  cards,
  step,
  faceUp,
  onAdvance,
  reduceMotion,
  onShake,
  standby = false,
}: {
  /**
   * Mounted early and invisible while the pack is still sealed, so the
   * hand-off from the pack costs nothing (and the covers are loading).
   */
  standby?: boolean;
  /** In reveal order. */
  cards: ReadonlyArray<CardData>;
  step: number;
  faceUp: boolean;
  onAdvance: () => void;
  reduceMotion: boolean;
  onShake: (rarity: Rarity) => void;
}) {
  const current = cards[step];
  const remaining = cards.length - step;
  const [throwDir, setThrowDir] = useState(1);

  return (
    <div
      className={`card-fit relative ${standby ? "pointer-events-none invisible" : ""}`}
      aria-hidden={standby || undefined}
    >
      {/* The face-down stack behind */}
      {Array.from({ length: Math.min(STACK.depth, remaining - 1) }, (_, j) => {
        const k = j + 1;
        return (
          <motion.div
            key={step + k}
            aria-hidden
            className="absolute inset-0"
            style={{ zIndex: -k }}
            initial={false}
            animate={{
              y: k * STACK.stepPx,
              scale: 1 - k * STACK.scale,
              opacity: 1 - k * 0.12,
            }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
          >
            <CardBack />
          </motion.div>
        );
      })}
      <AnimatePresence initial={false} custom={throwDir}>
        {current && (
          <TopCard
            key={`${current.id}-${step}`}
            card={current}
            first={step === 0}
            faceUp={faceUp}
            reduceMotion={reduceMotion}
            onFlip={onAdvance}
            onThrow={(dir) => {
              setThrowDir(dir);
              onAdvance();
            }}
            onShake={onShake}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function TopCard({
  card,
  first,
  faceUp,
  reduceMotion,
  onFlip,
  onThrow,
  onShake,
}: {
  card: CardData;
  first: boolean;
  faceUp: boolean;
  reduceMotion: boolean;
  onFlip: () => void;
  onThrow: (dir: number) => void;
  onShake: (rarity: Rarity) => void;
}) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-240, 240], [-16, 16]);
  const turn = useAnimationControls();
  const lift = useAnimationControls();
  const dragged = useRef(false);
  const [charging, setCharging] = useState(false);
  const [moment, setMoment] = useState(false);
  const r = card.rarity;

  const dir = useRef(1);
  const played = useRef(faceUp);

  // Face-down pose until `faceUp`; then the turn plays, whichever way the
  // flip came (tap, swipe, the Flip button, the keyboard).
  useEffect(() => {
    if (!faceUp) {
      turn.set({ rotateY: 180 });
      return;
    }
    if (played.current) return;
    played.current = true;
    if (reduceMotion) {
      turn.set({ rotateY: 0 });
      setMoment(true);
      return;
    }
    void (async () => {
      if (r === "legendary") {
        // Anticipation: a held breath before the Mythic turns.
        setCharging(true);
        await lift.start({
          scale: 0.94,
          transition: { duration: 0.3, ease: "easeIn" },
        });
        setCharging(false);
      }
      turn.set({ rotateY: dir.current > 0 ? 180 : -180 });
      haptic(
        r === "legendary"
          ? [22, 40, 30]
          : r === "foil"
            ? 18
            : r === "rare"
              ? 12
              : 7,
      );
      void lift.start({
        scale: big(r) ? [0.94, 1.12, 1] : [1, 1.06, 1],
        transition: { duration: big(r) ? 0.7 : 0.5, times: [0, 0.45, 1] },
      });
      await turn.start({
        rotateY: 0,
        transition: {
          type: "spring",
          stiffness: big(r) ? 120 : 170,
          damping: big(r) ? 13 : 17,
        },
      });
      setMoment(true);
      if (big(r)) onShake(r);
    })();
    // Runs once per card, when it turns face up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [faceUp]);

  function flip(d: number) {
    if (faceUp || charging) return;
    dir.current = d;
    onFlip();
  }

  function onDragEnd(_: unknown, info: PanInfo) {
    const far = Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 450;
    if (!far) return;
    const way = Math.sign(info.offset.x || info.velocity.x) || 1;
    if (!faceUp) flip(way);
    else onThrow(way);
  }

  const sparks = useMemo(
    () =>
      Array.from(
        {
          length: r === "legendary" ? 34 : big(r) ? 22 : r === "rare" ? 12 : 0,
        },
        (_, i) => {
          const a = (i / 34) * Math.PI * 2 + Math.random() * 0.6;
          const d = 120 + Math.random() * 140;
          return {
            x: Math.cos(a) * d,
            y: Math.sin(a) * d * 1.2,
            s: 3 + Math.random() * 5,
            c: SPARK[r][i % SPARK[r].length],
          };
        },
      ),
    [r],
  );

  return (
    <motion.div
      className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
      style={{ x, y, rotate, zIndex: 1 }}
      custom={1}
      initial={first ? false : { y: STACK.stepPx, scale: 1 - STACK.scale }}
      animate={{ y: 0, scale: 1 }}
      variants={{
        thrown: (way: number) =>
          reduceMotion
            ? { opacity: 0, transition: { duration: 0.12 } }
            : {
                x:
                  way *
                  (typeof window === "undefined"
                    ? 500
                    : window.innerWidth * 1.15),
                y: -60,
                opacity: 0.6,
                transition: { duration: 0.42, ease: [0.2, 0.7, 0.3, 1] },
              },
      }}
      exit="thrown"
      transition={{ type: "spring", stiffness: 320, damping: 26 }}
      drag={!reduceMotion}
      dragSnapToOrigin
      dragElastic={0.6}
      onDragStart={() => (dragged.current = true)}
      onDragEnd={onDragEnd}
      onPointerDown={() => (dragged.current = false)}
      onClick={() => {
        if (dragged.current) return;
        if (!faceUp) flip(1);
        else onThrow(1);
      }}
    >
      <motion.div
        className="relative h-full w-full"
        animate={lift}
        style={{ perspective: 1200 }}
      >
        {/* Mythic shiver while face down */}
        <motion.div
          className="relative h-full w-full [transform-style:preserve-3d]"
          animate={turn}
          initial={{ rotateY: faceUp ? 0 : 180 }}
        >
          <div className="absolute inset-0 [backface-visibility:hidden]">
            <Card
              card={card}
              live={faceUp}
              flippable={false}
              className="w-full"
            />
            {moment && !reduceMotion && r !== "common" && (
              <div aria-hidden className={`reveal-glint reveal-glint-${r}`} />
            )}
          </div>
          <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <motion.div
              className="absolute inset-0"
              animate={
                !faceUp && r === "legendary" && !reduceMotion
                  ? { x: [0, -1.5, 1.5, -1, 1, 0] }
                  : { x: 0 }
              }
              transition={
                !faceUp && r === "legendary" && !reduceMotion
                  ? { duration: 0.5, repeat: Infinity, repeatDelay: 0.6 }
                  : undefined
              }
            >
              <TellGlow
                rarity={faceUp ? null : r}
                reduceMotion={reduceMotion}
              />
              <CardBack />
            </motion.div>
          </div>
        </motion.div>
      </motion.div>

      {/* Sparks and flash after the turn */}
      {moment && !reduceMotion && sparks.length > 0 && (
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 z-10"
        >
          {sparks.map((p, i) => (
            <motion.span
              key={i}
              className="absolute rounded-full"
              style={{
                width: p.s,
                height: p.s,
                background: p.c,
                boxShadow: `0 0 8px ${p.c}`,
              }}
              initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
              animate={{ x: p.x, y: p.y + 40, opacity: 0, scale: 0.4 }}
              transition={{
                duration: 0.9 + (i % 5) * 0.08,
                ease: [0.1, 0.8, 0.3, 1],
              }}
            />
          ))}
        </div>
      )}
    </motion.div>
  );
}

/** A coloured halo behind a face-down Rare-or-better card: the tell. */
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
      style={{
        boxShadow: `0 0 ${rarity === "legendary" ? 60 : 40}px ${rarity === "legendary" ? 12 : 6}px ${color}`,
      }}
      animate={
        reduceMotion ? { opacity: 0.8 } : { opacity: [0.35, 0.95, 0.35] }
      }
      transition={
        reduceMotion
          ? undefined
          : {
              duration: rarity === "legendary" ? 0.9 : 1.4,
              repeat: Infinity,
              ease: "easeInOut",
            }
      }
    />
  );
}
