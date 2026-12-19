/**
 * Input parsing for the daily server functions. Client-safe on purpose:
 * TanStack Start can run validators in the browser, so nothing here may
 * import server-only modules.
 */

import type { PuzzleMode } from "@/lib/puzzle/types";
import { PUZZLE_MODES } from "@/db/schema";
import { isValidDate } from "@/lib/puzzle/schedule";

export interface DemoParams {
  date: string;
  mode: PuzzleMode;
  salt: string;
}

// ─────────────────────────────────────────────────────────────────────────────

export function parseDemo(raw: unknown): DemoParams | undefined {
  if (raw === undefined || raw === null) return undefined;
  const d = raw as Partial<DemoParams>;
  if (
    typeof d.date !== "string" ||
    !isValidDate(d.date) ||
    !PUZZLE_MODES.includes(d.mode as PuzzleMode) ||
    typeof d.salt !== "string" ||
    d.salt.length > 40
  ) {
    throw new Error("demo must be { date, mode, salt }");
  }
  return { date: d.date, mode: d.mode as PuzzleMode, salt: d.salt };
}

function parseMoves(raw: unknown): Array<unknown> {
  if (!Array.isArray(raw) || raw.length > 40)
    throw new Error("moves must be an array");
  return raw;
}

export interface PlayInput {
  moves: Array<unknown>;
  hints: boolean;
  demo?: DemoParams;
}

export function parsePlay(raw: unknown): PlayInput {
  const r = (raw ?? {}) as { moves?: unknown; hints?: unknown; demo?: unknown };
  return {
    moves: parseMoves(r.moves),
    hints: r.hints === true,
    demo: parseDemo(r.demo),
  };
}
