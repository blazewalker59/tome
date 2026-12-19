import { useSyncExternalStore } from "react";
import { claimDailyPackFn } from "@/server/packs";

/**
 * Unopened-pack count, shared by every badge (mobile tab bar, desktop nav).
 * `refreshPacks()` also claims today's free pack (idempotent on the server),
 * which is how "one free pack a day on sign-in" happens. The header calls it
 * on every navigation; badges just subscribe.
 */

let count: number | null = null;
const listeners = new Set<() => void>();
let inflight: Promise<void> | null = null;

function emit() {
  for (const l of listeners) l();
}

export function refreshPacks(): Promise<void> {
  inflight ??= claimDailyPackFn()
    .then((r) => {
      count = r.unopened;
      emit();
    })
    .catch(() => {})
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function clearPacks(): void {
  count = null;
  emit();
}

export function usePackCount(): number | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => count,
    () => null,
  );
}
