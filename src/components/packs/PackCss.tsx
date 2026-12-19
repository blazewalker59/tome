import { useEffect, useMemo, useRef, useState } from "react";
import { PACK, SEAM_Y, drawPackArt, fontsReady } from "./art";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import type { OpeningEvent, OpeningState, Side } from "@/lib/packs/opening";
import type { PackLook } from "@/lib/packs/palette";
import {
  TEAR_COMMIT,
  TEAR_SNAP,
  resist,
  ticksCrossed,
} from "@/lib/packs/opening";
import { PACK_PALETTE } from "@/lib/packs/palette";
import { haptic } from "@/lib/ui/haptics";

const SEAM_PCT = ((PACK.H / 2 - SEAM_Y) / PACK.H) * 100;
const TOOTH_PCT = (0.045 / PACK.H) * 100;

function hash(i: number) {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Zigzag top and bottom edges; the seam is jagged between body and strip. */
function polygons() {
  const N = 60;
  const teeth = (y: (i: number) => number) =>
    Array.from({ length: N + 1 }, (_, i) => `${(i / N) * 100}% ${y(i)}%`);
  const seam = Array.from(
    { length: N + 1 },
    (_, i) => `${(i / N) * 100}% ${SEAM_PCT + (hash(i) - 0.5) * 0.8}%`,
  );
  const top = teeth((i) => (i % 2 ? TOOTH_PCT : 0));
  const bottom = teeth((i) => 100 - (i % 2 ? TOOTH_PCT : 0)).reverse();
  return {
    strip: `polygon(${[...top, ...[...seam].reverse()].join(",")})`,
    body: `polygon(${[...seam, ...bottom].join(",")})`,
  };
}

/**
 * The pack without WebGL: the same printed foil art (drawn to a 2D canvas),
 * a CSS holo layer that follows the pointer, and the same finger-tracked
 * tear. Also the poster shown while the 3D pack loads (`poster`).
 * Reduced motion keeps the gesture and the button but drops the theatrics.
 */
export function PackCss({
  kind,
  title,
  count,
  state,
  dispatch,
  reduceMotion,
  poster = false,
  showcase = false,
}: {
  kind: PackLook;
  title: string;
  count: number;
  state: OpeningState;
  dispatch: (e: OpeningEvent) => void;
  reduceMotion: boolean;
  poster?: boolean;
  /** Packs landing: alive (float, tilt) but no tear; the page handles taps. */
  showcase?: boolean;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const grip = useRef<{ id: number; side: Side; tear: number } | null>(null);
  const [tear, setTear] = useState(0);
  const [side, setSide] = useState<Side>("left");
  const shapes = useMemo(polygons, []);
  const pal = PACK_PALETTE[kind];

  useEffect(() => {
    let live = true;
    void fontsReady()
      .then(() => {
        if (live)
          setSrc(drawPackArt(kind, title, count).front.toDataURL("image/png"));
      })
      .catch(() => {
        /* no 2D canvas (very old browser, test env): the controls still work */
      });
    return () => {
      live = false;
    };
  }, [kind, title, count]);

  const torn = state.phase === "torn";
  useEffect(() => {
    if (!torn || poster) return;
    if (!reduceMotion) haptic([16, 40, 24]);
    setTear(1);
    const t = window.setTimeout(
      () => dispatch({ type: "emerged" }),
      reduceMotion ? 60 : 820,
    );
    return () => window.clearTimeout(t);
  }, [torn, poster, reduceMotion, dispatch]);
  useEffect(() => {
    if (state.phase === "sealed") setTear(0);
  }, [state.phase]);

  function seamBand(e: ReactPointerEvent) {
    const r = ref.current!.getBoundingClientRect();
    const seamY = r.top + (r.height * SEAM_PCT) / 100;
    return {
      r,
      ok: e.clientY >= r.top - 40 && e.clientY <= seamY + 48,
    };
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (poster || state.phase !== "sealed") return;
    const { r, ok } = seamBand(e);
    if (!ok) return;
    const s: Side = e.clientX < r.left + r.width / 2 ? "left" : "right";
    grip.current = { id: e.pointerId, side: s, tear: 0 };
    setSide(s);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!reduceMotion) haptic(6);
    dispatch({ type: "grab", side: s });
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const g = grip.current;
    if (!g || g.id !== e.pointerId) {
      if (reduceMotion || (poster && !showcase)) return;
      el.style.setProperty(
        "--mx",
        `${((e.clientX - r.left) / r.width) * 100}%`,
      );
      el.style.setProperty(
        "--my",
        `${((e.clientY - r.top) / r.height) * 100}%`,
      );
      el.style.setProperty(
        "--ry",
        `${((e.clientX - r.left) / r.width - 0.5) * 16}deg`,
      );
      el.style.setProperty(
        "--rx",
        `${(0.5 - (e.clientY - r.top) / r.height) * 12}deg`,
      );
      return;
    }
    const frac = (e.clientX - r.left) / r.width;
    const finger = g.side === "left" ? frac : 1 - frac;
    const next = Math.max(g.tear, resist(finger));
    if (!reduceMotion && ticksCrossed(g.tear, next) > 0)
      haptic(next >= TEAR_COMMIT ? 10 : 5);
    g.tear = next;
    setTear(next);
    dispatch({ type: "drag", finger });
    if (next >= TEAR_SNAP) grip.current = null;
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const g = grip.current;
    if (!g || g.id !== e.pointerId) return;
    grip.current = null;
    dispatch({ type: "release" });
  }

  // The torn part of the strip lifts and swings from the far end.
  const t = state.phase === "sealed" ? 0 : tear;
  const dir = side === "left" ? -1 : 1;
  const stripStyle: CSSProperties = torn
    ? reduceMotion
      ? { opacity: 0, transition: "opacity 120ms" }
      : {
          transform: `translate(${-dir * 140}%, -260%) rotate(${-dir * 40}deg)`,
          opacity: 0,
          transition: "transform 700ms cubic-bezier(.2,.7,.3,1), opacity 700ms",
        }
    : {
        transformOrigin: side === "left" ? "100% 100%" : "0% 100%",
        transform: `rotate(${dir * t * 9}deg) translateY(${-t * 10}%)`,
        transition: grip.current
          ? "none"
          : "transform 420ms cubic-bezier(.3,1.6,.5,1)",
      };

  return (
    <div
      role={poster ? undefined : "button"}
      tabIndex={poster ? -1 : 0}
      aria-label={poster ? undefined : `Rip ${title}`}
      aria-hidden={poster || undefined}
      className="absolute inset-0 grid touch-none select-none place-items-center outline-none [container-type:size]"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={(e) => {
        if (
          !poster &&
          state.phase === "sealed" &&
          (e.key === "Enter" || e.key === " ")
        ) {
          e.preventDefault();
          dispatch({ type: "tearButton" });
        }
      }}
    >
      <div
        ref={ref}
        className={`pack-css relative ${reduceMotion || (poster && !showcase) ? "" : "pack-css-float"}`}
        style={{
          width: `min(76cqw, calc(86cqh * ${PACK.W / PACK.H}))`,
          aspectRatio: `${PACK.W} / ${PACK.H}`,
          ["--glow" as string]: pal.glow,
        }}
      >
        {src && (
          <>
            <div
              className="absolute inset-0 transition-[transform,opacity] duration-700 ease-in"
              style={{
                clipPath: shapes.body,
                transform:
                  torn && !reduceMotion ? "translateY(70%)" : undefined,
                opacity: torn ? 0 : 1,
                transitionDelay: torn && !reduceMotion ? "160ms" : undefined,
              }}
            >
              <img
                src={src}
                alt=""
                draggable={false}
                className="h-full w-full"
              />
              <div className="pack-css-holo" />
            </div>
            <div
              className="absolute inset-0"
              style={{ clipPath: shapes.strip, ...stripStyle }}
            >
              <img
                src={src}
                alt=""
                draggable={false}
                className="h-full w-full"
              />
              <div className="pack-css-holo" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
