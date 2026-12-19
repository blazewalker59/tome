import { useCallback, useSyncExternalStore } from "react";

/**
 * High-contrast letter colours for the word modes (orange / blue instead of
 * green / amber): the colour-blind-safe option. Remembered on this device.
 */

const KEY = "tome:high-contrast";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function useHighContrast(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => false,
  );
  const set = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(KEY, next ? "1" : "0");
    } catch {
      /* private mode: this session only */
    }
    for (const l of listeners) l();
  }, []);
  return [on, set];
}
