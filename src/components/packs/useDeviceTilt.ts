import { useCallback, useEffect, useRef, useState } from "react";

type Listener = (x: number, y: number) => void;

interface IOSOrientation {
  requestPermission?: () => Promise<"granted" | "denied">;
}

/**
 * Device tilt as -1..1 on each axis, relative to how you were holding the
 * phone when it started.
 *
 * iOS gates orientation behind a permission that must be requested from a
 * tap, so `needsPermission` tells the caller to show a "Tilt to shine" chip
 * and call `enable()` from its click. Android and others start straight
 * away. Desktop never fires these events; pointer parallax covers it.
 */
export function useDeviceTilt(onTilt: Listener, active: boolean) {
  const cb = useRef(onTilt);
  cb.current = onTilt;
  const [needsPermission, setNeedsPermission] = useState(false);
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("DeviceOrientationEvent" in window))
      return;
    // Phones and tablets only: a desktop has no tilt worth asking for.
    if (!window.matchMedia?.("(pointer: coarse)").matches) return;
    const DOE = window.DeviceOrientationEvent as unknown as IOSOrientation;
    if (typeof DOE.requestPermission === "function") setNeedsPermission(true);
    else setOn(true);
  }, []);

  useEffect(() => {
    if (!on || !active) return;
    let base: { b: number; g: number } | null = null;
    const handle = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      if (!base) base = { b: e.beta, g: e.gamma };
      // Drift the baseline slowly so a new resting angle becomes neutral.
      base.b += (e.beta - base.b) * 0.01;
      base.g += (e.gamma - base.g) * 0.01;
      cb.current((e.gamma - base.g) / 22, (e.beta - base.b) / 22);
    };
    window.addEventListener("deviceorientation", handle);
    return () => window.removeEventListener("deviceorientation", handle);
  }, [on, active]);

  const enable = useCallback(async () => {
    const DOE = window.DeviceOrientationEvent as unknown as IOSOrientation;
    try {
      const r = await DOE.requestPermission?.();
      if (r === "granted") setOn(true);
    } catch {
      /* denied or unavailable: pointer parallax still works */
    }
    setNeedsPermission(false);
  }, []);

  return { needsPermission: needsPermission && !on, enable, on };
}
