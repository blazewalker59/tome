/**
 * The pack opening, as pure logic: a state machine for the ceremony and the
 * small physics rules for the tear. No DOM, no three.js, so it's unit-tested
 * and shared by the WebGL pack and the CSS fallback.
 *
 *   sealed ──grab──▶ tearing ──release (≥ commit)──▶ torn ──emerged──▶ revealing ──▶ done
 *     ▲                 │  └──drag reaches the end──▶ torn
 *     └──release (< commit): springs back
 *   sealed ──tear button / Enter──▶ torn (the same snap, played for you)
 *
 * The server has already rolled and recorded the cards when the page loads;
 * none of this decides what you pulled, only how it's shown.
 */

export type Side = "left" | "right";

export type OpeningState =
  | { phase: "sealed" }
  /** Finger down on the crimp. `tear` is 0..1 along the seam from `side`. */
  | { phase: "tearing"; side: Side; tear: number }
  /** The strip has snapped off; card backs slide out of the pouch. */
  | { phase: "torn"; side: Side }
  | { phase: "revealing"; step: number; faceUp: boolean }
  | { phase: "done" };

export type OpeningEvent =
  | { type: "grab"; side: Side }
  /** Finger position along the seam, 0..1 from the side the tear started. */
  | { type: "drag"; finger: number }
  | { type: "release" }
  | { type: "tearButton" }
  /** The cards have slid out of the pouch. */
  | { type: "emerged" }
  /** Tap or swipe: flips a face-down card, else moves to the next one. */
  | { type: "advance" }
  | { type: "revealAll" };

/** Release past this and the tear finishes itself; below it, it heals. */
export const TEAR_COMMIT = 0.66;
/** Reaching this while dragging snaps the strip off immediately. */
export const TEAR_SNAP = 0.985;

export const INITIAL: OpeningState = { phase: "sealed" };

/**
 * Foil resistance: the first few millimetres are stiff (you have to pierce
 * the seal), then it gives. Maps finger travel to tear progress; monotone,
 * 0 → 0 and 1 → 1.
 */
export function resist(finger: number): number {
  const f = Math.min(1, Math.max(0, finger));
  const PIERCE = 0.12;
  if (f <= PIERCE) return f * 0.45;
  const start = PIERCE * 0.45;
  return start + ((f - PIERCE) / (1 - PIERCE)) * (1 - start);
}

export function reduce(
  state: OpeningState,
  event: OpeningEvent,
  count: number,
): OpeningState {
  switch (state.phase) {
    case "sealed":
      if (event.type === "grab")
        return { phase: "tearing", side: event.side, tear: 0 };
      if (event.type === "tearButton") return { phase: "torn", side: "left" };
      return state;

    case "tearing":
      if (event.type === "drag") {
        // A tear never heals while you hold it: progress only goes forward.
        const tear = Math.max(state.tear, resist(event.finger));
        if (tear >= TEAR_SNAP) return { phase: "torn", side: state.side };
        return { ...state, tear };
      }
      if (event.type === "release")
        return state.tear >= TEAR_COMMIT
          ? { phase: "torn", side: state.side }
          : { phase: "sealed" };
      if (event.type === "tearButton")
        return { phase: "torn", side: state.side };
      return state;

    case "torn":
      if (event.type === "emerged")
        return count > 0
          ? { phase: "revealing", step: 0, faceUp: false }
          : { phase: "done" };
      return state;

    case "revealing":
      if (event.type === "advance") {
        if (!state.faceUp) return { ...state, faceUp: true };
        if (state.step >= count - 1) return { phase: "done" };
        return { phase: "revealing", step: state.step + 1, faceUp: false };
      }
      if (event.type === "revealAll") return { phase: "done" };
      return state;

    case "done":
      return state;
  }
}

/** Haptic tick spacing while tearing: one tick per this much progress. */
export const TICK_EVERY = 0.12;

/** How many haptic ticks a tear from `prev` to `next` crosses. */
export function ticksCrossed(prev: number, next: number): number {
  if (next <= prev) return 0;
  return Math.floor(next / TICK_EVERY) - Math.floor(prev / TICK_EVERY);
}

export type Renderer = "webgl" | "css";

export interface RenderEnv {
  /** A hardware WebGL context could be created. */
  webgl: boolean;
  reducedMotion: boolean;
  /** The GPU context was lost this session (don't try again). */
  contextLost?: boolean;
  /** Data Saver / Save-Data: skip the ~150 KB 3D bundle. */
  saveData?: boolean;
}

/**
 * The 3D pack only when it can run well and is wanted; otherwise the CSS
 * pack, which keeps every step (and reduced motion drops the theatrics).
 */
export function chooseRenderer(env: RenderEnv): Renderer {
  if (env.reducedMotion) return "css";
  if (!env.webgl || env.contextLost || env.saveData) return "css";
  return "webgl";
}

/** Probe for a hardware WebGL context, without keeping it. */
export function probeWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) ??
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/**
 * The face-down stack in the reveal: cards behind the top one sit `stepPx`
 * lower and `scale` smaller each. The 3D cards settle into exactly this
 * shape so the hand-off to the DOM is seamless.
 */
export const STACK = { depth: 3, stepPx: 9, scale: 0.045 } as const;
