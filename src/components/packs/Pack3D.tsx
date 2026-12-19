import { useEffect, useRef, useState } from "react";
import { Smartphone } from "lucide-react";
import { useDeviceTilt } from "./useDeviceTilt";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { PackScene, ScreenFrame } from "./pack3d/scene";
import type { OpeningEvent, OpeningState, Side } from "@/lib/packs/opening";
import type { PackKind } from "@/db/schema";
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

interface Grip {
  id: number;
  side: Side;
  frame: ScreenFrame;
  tear: number;
}

/**
 * The 3D booster on a canvas that fills the card stage. Lazy-loads three.js
 * on mount; calls `onReady` after the first frame so the poster underneath
 * can step aside, and `onFail` if the chunk or the GPU lets us down.
 */
export function Pack3D({
  kind,
  title,
  count,
  state,
  dispatch,
  onReady,
  onFail,
}: {
  kind: PackKind;
  title: string;
  count: number;
  state: OpeningState;
  dispatch: (e: OpeningEvent) => void;
  onReady: () => void;
  onFail: (reason: "load" | "lost") => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<PackScene | null>(null);
  const grip = useRef<Grip | null>(null);
  const [ready, setReady] = useState(false);
  const cbs = useRef({ dispatch, onReady, onFail });
  cbs.current = { dispatch, onReady, onFail };

  useEffect(() => {
    let cancelled = false;
    let scene: PackScene | null = null;
    const canvas = canvasRef.current!;
    const ro = new ResizeObserver(([e]) => {
      const r = e!.contentRect;
      scene?.resize(r.width, r.height);
    });
    ro.observe(canvas);
    import("./pack3d/scene")
      .then(({ PackScene }) =>
        PackScene.create({
          canvas,
          kind,
          title,
          count,
          onContextLost: () => cbs.current.onFail("lost"),
          onSnap: () => haptic([16, 40, 24]),
          onEmerged: () => cbs.current.dispatch({ type: "emerged" }),
        }),
      )
      .then((s) => {
        if (cancelled) return s.dispose();
        scene = s;
        sceneRef.current = s;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (cancelled) return;
            setReady(true);
            cbs.current.onReady();
          }),
        );
      })
      .catch(() => !cancelled && cbs.current.onFail("load"));
    return () => {
      cancelled = true;
      ro.disconnect();
      scene?.dispose();
      sceneRef.current = null;
    };
    // One scene per pack.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The reducer decided the strip comes off (released past the commit
  // point, dragged to the end, or the button): play the rest and snap.
  useEffect(() => {
    if (state.phase === "torn") sceneRef.current?.autoTear(state.side);
  }, [state]);

  const tilt = useDeviceTilt(
    (x, y) => sceneRef.current?.setTilt(x, y),
    state.phase === "sealed",
  );

  function local(e: ReactPointerEvent) {
    const r = canvasRef.current!.getBoundingClientRect();
    return {
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      w: r.width,
      h: r.height,
    };
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    const scene = sceneRef.current;
    if (!scene || state.phase !== "sealed") return;
    const p = local(e);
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
    dispatch({ type: "grab", side });
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const scene = sceneRef.current;
    if (!scene) return;
    const p = local(e);
    const g = grip.current;
    if (!g || g.id !== e.pointerId) {
      // Parallax: the pack leans toward the pointer (mouse hover or a drag
      // anywhere off the seam).
      if (state.phase === "sealed" && (e.pointerType === "mouse" || e.buttons))
        scene.setTilt((p.x / p.w) * 2 - 1, (p.y / p.h) * 2 - 1);
      return;
    }
    const frac = (p.x - g.frame.left) / (g.frame.right - g.frame.left);
    const finger = g.side === "left" ? frac : 1 - frac;
    const next = Math.max(g.tear, resist(finger));
    if (ticksCrossed(g.tear, next) > 0) haptic(next >= TEAR_COMMIT ? 10 : 5);
    g.tear = next;
    scene.follow(next, g.side, Math.max(0, Math.min(1, finger)));
    dispatch({ type: "drag", finger });
    if (next >= TEAR_SNAP) grip.current = null;
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const g = grip.current;
    if (!g || g.id !== e.pointerId) {
      if (e.pointerType !== "mouse") sceneRef.current?.setTilt(0, 0);
      return;
    }
    grip.current = null;
    sceneRef.current?.release(g.tear >= TEAR_COMMIT);
    dispatch({ type: "release" });
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Rip ${title}`}
      className="absolute inset-0 touch-none select-none outline-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={(e) =>
        e.pointerType === "mouse" && sceneRef.current?.setTilt(0, 0)
      }
      onKeyDown={(e) => {
        if (state.phase === "sealed" && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          dispatch({ type: "tearButton" });
        }
      }}
    >
      <canvas
        ref={canvasRef}
        className={`h-full w-full transition-opacity duration-300 ${ready ? "opacity-100" : "opacity-0"}`}
      />
      {ready && tilt.needsPermission && state.phase === "sealed" && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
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
