import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Smartphone } from "lucide-react";
import { useDeviceTilt } from "./useDeviceTilt";
import {
  acquireScene,
  claimWarm,
  dropScene,
  releaseScene,
  warmScene,
} from "./sceneHost";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { PackHandlers, PackScene, ScreenFrame } from "./pack3d/scene";
import type { OpeningEvent, OpeningState, Side } from "@/lib/packs/opening";
import type { PackLook } from "@/lib/packs/palette";
import {
  TEAR_COMMIT,
  TEAR_SNAP,
  resist,
  ticksCrossed,
} from "@/lib/packs/opening";
import { haptic } from "@/lib/ui/haptics";

/** Start fetching the 3D chunk early (e.g. on the Packs list). */
export function preloadPack3D() {
  void import("./pack3d/scene");
}

/** Is a sealed 3D pack already live (so a page can skip its poster)? */
export function hasWarmPack(): boolean {
  return Boolean(warmScene());
}

interface Grip {
  id: number;
  side: Side;
  frame: ScreenFrame;
  tear: number;
}

type Props = {
  kind: PackLook;
  title: string;
  count: number;
  onReady: () => void;
  onFail: (reason: "load" | "lost") => void;
} & (
  | {
      /** The Packs landing: tilt and sway; tap opens, swipe browses. */
      mode: "landing";
      label: string;
      onTap: () => void;
      onSwipe: (dir: -1 | 1) => void;
      /** Which way the last swipe went, for the slide. */
      swipeDir: -1 | 1;
    }
  | {
      /** The opening: tear along the seam. */
      mode: "opening";
      state: OpeningState;
      dispatch: (e: OpeningEvent) => void;
    }
);

/**
 * The 3D booster in a stage-filling box. Borrows the shared scene
 * (`sceneHost`), so the landing and the opening show the same live pack and
 * the hand-off between them is seamless. Calls `onReady` once it's drawing
 * and `onFail` if the chunk or the GPU lets us down.
 */
export function Pack3D(props: Props) {
  const { kind, title, count } = props;
  const box = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<PackScene | null>(null);
  const grip = useRef<Grip | null>(null);
  const tap = useRef<{ id: number; x: number; y: number; t: number } | null>(
    null,
  );
  const [ready, setReady] = useState(() => hasWarmPack());
  const latest = useRef(props);
  latest.current = props;

  const handlers: PackHandlers = {
    onContextLost: () => {
      if (sceneRef.current) dropScene(sceneRef.current);
      sceneRef.current = null;
      latest.current.onFail("lost");
    },
    onSnap: () => haptic([16, 40, 24]),
    onEmerged: () => {
      const p = latest.current;
      if (p.mode === "opening") p.dispatch({ type: "emerged" });
    },
  };

  // Borrow the scene; a warm one is attached in the same frame.
  useLayoutEffect(() => {
    let cancelled = false;
    const el = box.current!;
    const attach = (s: PackScene) => {
      sceneRef.current = s;
      el.appendChild(s.canvas);
      const r = el.getBoundingClientRect();
      s.resize(r.width, r.height);
    };
    const warm = claimWarm(kind, title, count, handlers);
    if (warm) {
      attach(warm);
      latest.current.onReady();
    } else {
      acquireScene(kind, title, count, handlers)
        .then((s) => {
          if (cancelled) return releaseScene(s);
          attach(s);
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              if (cancelled) return;
              setReady(true);
              latest.current.onReady();
            }),
          );
        })
        .catch(() => !cancelled && latest.current.onFail("load"));
    }
    const ro = new ResizeObserver(([e]) => {
      const r = e!.contentRect;
      sceneRef.current?.resize(r.width, r.height);
    });
    ro.observe(el);
    return () => {
      cancelled = true;
      ro.disconnect();
      if (sceneRef.current) releaseScene(sceneRef.current);
      sceneRef.current = null;
    };
    // One borrow per mount; pack changes go through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Landing: a different pack slides in; opening: art follows props.
  const shown = useRef(`${kind}|${title}|${count}`);
  useEffect(() => {
    const key = `${kind}|${title}|${count}`;
    if (key === shown.current) return;
    shown.current = key;
    const s = sceneRef.current;
    if (!s) return;
    if (props.mode === "landing") s.swap(kind, title, count, props.swipeDir);
    else s.setPack(kind, title, count);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, title, count]);

  // The reducer decided the strip comes off: play the rest and snap.
  const state = props.mode === "opening" ? props.state : null;
  useEffect(() => {
    if (state?.phase === "torn") sceneRef.current?.autoTear(state.side);
  }, [state]);

  const sealed = props.mode === "landing" || state?.phase === "sealed";
  const tilt = useDeviceTilt((x, y) => sceneRef.current?.setTilt(x, y), sealed);

  function local(e: ReactPointerEvent) {
    const r = box.current!.getBoundingClientRect();
    return {
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      w: r.width,
      h: r.height,
    };
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    const scene = sceneRef.current;
    if (!scene) return;
    const p = local(e);
    if (props.mode === "landing") {
      tap.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        t: e.timeStamp,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (props.state.phase !== "sealed") return;
    const f = scene.screenFrame();
    const inBand =
      p.y >= f.top - 40 &&
      p.y <= f.seam + 48 &&
      p.x >= f.left - 48 &&
      p.x <= f.right + 48;
    if (!inBand) return;
    const side: Side = p.x < (f.left + f.right) / 2 ? "left" : "right";
    grip.current = { id: e.pointerId, side, frame: f, tear: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    haptic(6);
    props.dispatch({ type: "grab", side });
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const scene = sceneRef.current;
    if (!scene) return;
    const p = local(e);
    const g = grip.current;
    if (props.mode === "landing" || !g || g.id !== e.pointerId) {
      // Parallax: the pack leans toward the pointer.
      if (sealed && (e.pointerType === "mouse" || e.buttons))
        scene.setTilt((p.x / p.w) * 2 - 1, (p.y / p.h) * 2 - 1);
      return;
    }
    const frac = (p.x - g.frame.left) / (g.frame.right - g.frame.left);
    const finger = g.side === "left" ? frac : 1 - frac;
    const next = Math.max(g.tear, resist(finger));
    if (ticksCrossed(g.tear, next) > 0) haptic(next >= TEAR_COMMIT ? 10 : 5);
    g.tear = next;
    scene.follow(next, g.side, Math.max(0, Math.min(1, finger)));
    props.dispatch({ type: "drag", finger });
    if (next >= TEAR_SNAP) grip.current = null;
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (props.mode === "landing") {
      const t = tap.current;
      tap.current = null;
      if (e.pointerType !== "mouse") sceneRef.current?.setTilt(0, 0);
      if (!t || t.id !== e.pointerId || e.type === "pointercancel") return;
      const dx = e.clientX - t.x;
      const dy = e.clientY - t.y;
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        haptic(5);
        props.onSwipe(dx < 0 ? 1 : -1);
      } else if (Math.hypot(dx, dy) < 12 && e.timeStamp - t.t < 500) {
        haptic(8);
        props.onTap();
      }
      return;
    }
    const g = grip.current;
    if (!g || g.id !== e.pointerId) {
      if (e.pointerType !== "mouse") sceneRef.current?.setTilt(0, 0);
      return;
    }
    grip.current = null;
    sceneRef.current?.release(g.tear >= TEAR_COMMIT);
    props.dispatch({ type: "release" });
  }

  const label = props.mode === "landing" ? props.label : `Rip ${title}`;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={label}
      className="absolute inset-0 touch-none select-none outline-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={(e) =>
        e.pointerType === "mouse" && sceneRef.current?.setTilt(0, 0)
      }
      onKeyDown={(e) => {
        if (props.mode === "landing") {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            props.onTap();
          } else if (e.key === "ArrowRight") props.onSwipe(1);
          else if (e.key === "ArrowLeft") props.onSwipe(-1);
          return;
        }
        if (
          props.state.phase === "sealed" &&
          (e.key === "Enter" || e.key === " ")
        ) {
          e.preventDefault();
          props.dispatch({ type: "tearButton" });
        }
      }}
    >
      <div
        ref={box}
        className={`h-full w-full transition-opacity duration-300 ${ready ? "opacity-100" : "opacity-0"}`}
      />
      {ready && tilt.needsPermission && sealed && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={() => void tilt.enable()}
          className="absolute right-1 top-1 inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--panel)]/80 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)] backdrop-blur"
        >
          <Smartphone aria-hidden className="h-3.5 w-3.5" />
          Tilt to shine
        </button>
      )}
    </div>
  );
}
