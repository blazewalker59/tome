import { useCallback, useEffect, useRef, useState } from "react";
import type {
  DailyView,
  DemoParams,
  PlayView,
  RevealView,
} from "@/server/daily";
import type { SavedProgress } from "@/lib/puzzle/intro";
import type { Move } from "@/lib/puzzle/types";
import { trioStatus } from "@/lib/puzzle/play";
import { finishDailyFn, playDailyFn } from "@/server/daily";

/**
 * One day's game state, shared by the rating and word boards.
 *
 * Moves are the source of truth: every play sends ALL moves and the server
 * replays them, so the client can't fake a result. The latest server reply
 * is cached in localStorage per (day, mode, demo salt) so a reload resumes
 * instantly. When the game ends we call `finishDailyFn` for the reveal and
 * the puzzle pack; if the player finished signed-out and later signs in,
 * finishing again on load claims the pack (the server grant is idempotent).
 */

interface Saved {
  moves: Array<Move>;
  hints: boolean;
  play: PlayView | null;
  reveal: RevealView | null;
}

const EMPTY: Saved = { moves: [], hints: false, play: null, reveal: null };

export type Status = "playing" | "won" | "lost";

export function statusOf(play: PlayView | null): Status {
  if (!play) return "playing";
  if (play.trio) return trioStatus(play.trio);
  return play.word?.state.status ?? "playing";
}

export function savedKey(view: DailyView, demo?: DemoParams): string {
  return `tome-daily:v3:${view.date}:${view.mode}:${demo?.salt ?? "live"}`;
}

/** Read today's local progress without mounting the game (for the intro). */
export function peekProgress(
  view: DailyView,
  demo?: DemoParams,
): SavedProgress | null {
  try {
    const raw = window.localStorage.getItem(savedKey(view, demo));
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    return {
      moves: saved.moves?.length ?? 0,
      status: statusOf(saved.play ?? null),
    };
  } catch {
    return null;
  }
}

export function useDailyGame(view: DailyView, demo?: DemoParams) {
  const key = savedKey(view, demo);
  const [saved, setSaved] = useState<Saved>(EMPTY);
  const [hydrated, setHydrated] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedRef = useRef(saved);
  savedRef.current = saved;

  const persist = useCallback(
    (next: Saved) => {
      setSaved(next);
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Private mode / quota: the game still works for this session.
      }
    },
    [key],
  );

  // Hydrate: local save first; else a game this account already finished
  // on another device (replayed on the server to rebuild the board).
  useEffect(() => {
    let cancelled = false;
    let local: Saved = EMPTY;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) local = { ...EMPTY, ...(JSON.parse(raw) as Saved) };
    } catch {
      local = EMPTY;
    }
    if (local.moves.length === 0 && view.recorded) {
      const { moves, hints } = view.recorded;
      void playDailyFn({ data: { moves, hints, demo } })
        .then((replayed) => {
          if (!cancelled) {
            persist({
              moves: moves as Array<Move>,
              hints,
              play: replayed,
              reveal: null,
            });
          }
        })
        .finally(() => !cancelled && setHydrated(true));
    } else {
      setSaved(local);
      setHydrated(true);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const status = statusOf(saved.play);

  // Finish → reveal + pack. Re-run after sign-in to claim the puzzle pack.
  useEffect(() => {
    if (!hydrated || status === "playing") return;
    const r = saved.reveal;
    if (r && !(r.pack === "sign-in" && view.signedIn)) return;
    let cancelled = false;
    void finishDailyFn({
      data: { moves: saved.moves, hints: saved.hints, demo },
    })
      .then((reveal) => {
        if (!cancelled) persist({ ...savedRef.current, reveal });
      })
      .catch(
        () =>
          !cancelled && setError("Couldn't load the answer. Reload to retry."),
      );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, status, saved.reveal, view.signedIn]);

  async function play(move: Move): Promise<PlayView | null> {
    if (pending || status !== "playing") return null;
    setPending(true);
    setError(null);
    const moves = [...saved.moves, move];
    try {
      const result = await playDailyFn({
        data: { moves, hints: saved.hints, demo },
      });
      persist({ ...saved, moves, play: result });
      return result;
    } catch {
      setError("That didn't go through. Try again.");
      return null;
    } finally {
      setPending(false);
    }
  }

  return {
    hydrated,
    pending,
    error,
    status,
    moves: saved.moves,
    hints: saved.hints,
    play: saved.play,
    reveal: saved.reveal,
    setHints: (hints: boolean) => persist({ ...saved, hints }),
    move: play,
    reset: () => persist(EMPTY),
  };
}
