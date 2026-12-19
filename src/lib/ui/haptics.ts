/**
 * Best-effort haptics.
 *
 * - Android / Chrome: `navigator.vibrate` (patterns supported).
 * - iOS Safari has no Vibration API. Since iOS 18, toggling an
 *   `<input type="checkbox" switch>` plays the system's light tick, and it
 *   works when triggered from inside a touch handler. We use that for single
 *   ticks; patterns collapse to one tick. Outside a user gesture it does
 *   nothing, which is the right failure.
 * - Everything else: silent.
 */

let iosLabel: HTMLLabelElement | null = null;

function iosTick() {
  if (typeof document === "undefined") return;
  if (!iosLabel) {
    const label = document.createElement("label");
    label.setAttribute("aria-hidden", "true");
    label.style.display = "none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    label.appendChild(input);
    document.head.appendChild(label);
    iosLabel = label;
  }
  iosLabel.click();
}

function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function haptic(pattern: number | Array<number> = 8): void {
  if (typeof navigator === "undefined") return;
  if (typeof navigator.vibrate === "function") {
    navigator.vibrate(pattern);
    return;
  }
  if (isIOS()) iosTick();
}
