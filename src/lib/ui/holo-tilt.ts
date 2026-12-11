import { useEffect, useSyncExternalStore } from "react";
import type { RefObject } from "react";

/**
 * "Shader-lite" holo tilt.
 *
 * Writes four CSS custom properties on the target element, which the card and
 * booster CSS consume for both the 3D tilt and the position of the foil
 * gradients and the glare:
 *
 *   --rx / --ry  tilt in degrees
 *   --mx / --my  light position as a percentage of the element
 *
 * and toggles `data-tilting` while the pointer is over it. All updates go
 * through one rAF per frame and never touch React state, so a grid of 50
 * cards costs nothing until a pointer actually moves over one.
 *
 * Gyroscope: opt-in (`gyro: true`, used for the single hero card on a page).
 * Only wired where the browser exposes orientation without a permission
 * prompt — iOS gates it behind `DeviceOrientationEvent.requestPermission()`,
 * and an unprompted permission dialog for a sparkle is not a trade we make.
 *
 * Reduced motion: a complete no-op. The CSS also pins the transform, so the
 * card stays still even if something else writes the variables.
 */
export interface HoloTiltOptions {
  /** Max tilt in degrees on each axis. */
  maxTilt?: number;
  /** Also follow device orientation where available without a prompt. */
  gyro?: boolean;
  /** Disable entirely (e.g. while the card is being flipped or dragged). */
  disabled?: boolean;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function useHoloTilt(
  ref: RefObject<HTMLElement | null>,
  { maxTilt = 12, gyro = false, disabled = false }: HoloTiltOptions = {},
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || disabled || prefersReducedMotion()) return;

    let frame = 0;
    let pending: { x: number; y: number } | null = null;

    const apply = () => {
      frame = 0;
      if (!pending) return;
      const { x, y } = pending;
      el.style.setProperty("--rx", `${((0.5 - y) * maxTilt).toFixed(2)}deg`);
      el.style.setProperty(
        "--ry",
        `${((x - 0.5) * maxTilt * 1.3).toFixed(2)}deg`,
      );
      el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
      el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    };

    const queue = (x: number, y: number) => {
      pending = {
        x: Math.min(1, Math.max(0, x)),
        y: Math.min(1, Math.max(0, y)),
      };
      if (!frame) frame = requestAnimationFrame(apply);
    };

    const reset = () => {
      pending = null;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      el.dataset.tilting = "false";
      for (const p of ["--rx", "--ry", "--mx", "--my"])
        el.style.removeProperty(p);
    };

    const onMove = (e: PointerEvent) => {
      // Touch drags belong to scrolling and swipe gestures, not tilt.
      if (e.pointerType === "touch") return;
      const r = el.getBoundingClientRect();
      el.dataset.tilting = "true";
      queue((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", reset);

    let onOrient: ((e: DeviceOrientationEvent) => void) | null = null;
    const needsPermission =
      typeof DeviceOrientationEvent !== "undefined" &&
      typeof (
        DeviceOrientationEvent as unknown as { requestPermission?: unknown }
      ).requestPermission === "function";
    if (
      gyro &&
      typeof window !== "undefined" &&
      "DeviceOrientationEvent" in window &&
      !needsPermission
    ) {
      onOrient = (e) => {
        if (e.beta == null || e.gamma == null) return;
        el.dataset.tilting = "true";
        // beta: front/back (-180..180, ~45 when held), gamma: left/right (-90..90)
        queue(0.5 + e.gamma / 60, 0.5 + (e.beta - 45) / 60);
      };
      window.addEventListener("deviceorientation", onOrient);
    }

    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", reset);
      if (onOrient) window.removeEventListener("deviceorientation", onOrient);
      reset();
    };
  }, [ref, maxTilt, gyro, disabled]);
}

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return () => {};
  }
  const mql = window.matchMedia(REDUCED_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

/**
 * Live `prefers-reduced-motion` as a React value. Reads the media query on
 * every render via `useSyncExternalStore`, so it is correct from the first
 * client render and tracks changes; the server snapshot is `false` (motion
 * on), which only affects animation props, never markup.
 */
export function useReducedMotionPref(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    prefersReducedMotion,
    () => false,
  );
}
