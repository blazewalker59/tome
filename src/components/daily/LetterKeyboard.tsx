import { useEffect } from "react";
import { CornerDownLeft, Delete } from "lucide-react";
import type { Mark } from "@/lib/puzzle/word";

const MARK_WORD: Record<Mark, string> = {
  correct: "in place",
  present: "in the answer",
  absent: "not in the answer",
};

/**
 * On-screen keyboard for the word modes, docked to the bottom edge (the tab
 * bar steps aside during a game; see `src/lib/ui/immersive.ts`).
 *
 * A real <input> summons the phone's keyboard, and iOS then scrolls the page
 * and lifts the fixed tab bar: the blanks and clue cards jump out of view
 * mid-guess. Drawing our own keys keeps every element where it is. Physical
 * keyboards still work (letters, Backspace, Enter).
 */

const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

export function LetterKeyboard({
  onLetter,
  onBackspace,
  onEnter,
  canEnter,
  disabled,
  states = {},
}: {
  onLetter: (l: string) => void;
  onBackspace: () => void;
  onEnter: () => void;
  canEnter: boolean;
  disabled: boolean;
  /** Best known state per letter: green / yellow / grey keys. */
  states?: Record<string, Mark>;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (disabled || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Backspace") {
        e.preventDefault();
        onBackspace();
      } else if (e.key === "Enter") {
        e.preventDefault();
        onEnter();
      } else if (/^[a-z]$/i.test(e.key)) {
        onLetter(e.key.toUpperCase());
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [disabled, onLetter, onBackspace, onEnter]);

  const key =
    "grid h-11 flex-1 touch-manipulation select-none place-items-center rounded-lg font-mono text-[15px] font-bold transition active:scale-95 disabled:opacity-40";

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:bottom-4"
      aria-label="Keyboard"
    >
      <div className="pointer-events-auto mx-auto max-w-md space-y-1.5 rounded-[22px] border border-[var(--line-strong)] bg-[rgba(20,20,31,0.96)] p-2 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl">
        {ROWS.map((row, r) => (
          <div key={row} className="flex gap-1">
            {r === 2 && (
              <button
                type="button"
                onClick={onEnter}
                disabled={disabled || !canEnter}
                aria-label="Guess"
                className={`${key} flex-[1.6] bg-[var(--accent)] text-[var(--on-accent)]`}
              >
                <CornerDownLeft aria-hidden className="h-4 w-4" />
              </button>
            )}
            {[...row].map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => onLetter(l)}
                disabled={disabled}
                aria-label={states[l] ? `${l}, ${MARK_WORD[states[l]]}` : l}
                className={`${key} border ${
                  states[l]
                    ? `mark-${states[l]}`
                    : "border-[var(--line-strong)] bg-[var(--panel)] text-[var(--text)]"
                }`}
              >
                {l}
              </button>
            ))}
            {r === 2 && (
              <button
                type="button"
                onClick={onBackspace}
                disabled={disabled}
                aria-label="Delete letter"
                className={`${key} flex-[1.6] border border-[var(--line-strong)] bg-[var(--panel-2)] text-[var(--text)]`}
              >
                <Delete aria-hidden className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
