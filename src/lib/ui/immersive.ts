import { useEffect, useSyncExternalStore } from "react";

/**
 * Immersive mode: while a daily game is in progress, the bottom tab bar
 * steps aside so the game's own dock (guess tray or keyboard) owns the
 * bottom of the screen. One owner at a time, never stacked.
 *
 * Games call `useImmersive(active)`; `BottomTabs` reads `useIsImmersive()`.
 */

let immersive = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (immersive === next) return;
  immersive = next;
  for (const l of listeners) l();
}

export function useIsImmersive(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => immersive,
    () => false,
  );
}

/** Hold immersive mode while `active`; released on unmount. */
export function useImmersive(active: boolean): void {
  useEffect(() => {
    set(active);
    return () => set(false);
  }, [active]);
}
