/**
 * The puzzle calendar.
 *
 * **Day boundary: one global "Tome day", midnight to midnight in
 * America/New_York.** Everyone plays the same puzzle number at the same
 * moment, the server decides what "today" is (clients never send a date),
 * and a day's puzzle is open for its whole 24 hours. Future days are
 * unreachable except through the admin demo tools.
 *
 * **Weekly rotation**, alternating rating and word modes:
 *   Mon Highest · Tue Name the Author · Wed Closest · Thu Lowest ·
 *   Fri Name the Title · Sat Exact · Sun Middle
 */

import type { PuzzleMode } from "@/lib/puzzle/types";

export const TOME_TIMEZONE = "America/New_York";
/** Puzzle #1. */
export const PUZZLE_EPOCH = "2026-12-01";

/** Indexed by UTC weekday of the calendar date (0 = Sunday). */
export const WEEKLY_ROTATION: ReadonlyArray<PuzzleMode> = [
  "middle",
  "highest",
  "author",
  "closest",
  "lowest",
  "title",
  "exact",
];

export const MODE_LABEL: Record<PuzzleMode, string> = {
  highest: "Highest",
  lowest: "Lowest",
  closest: "Closest",
  exact: "Exact",
  middle: "Middle",
  author: "Name the Author",
  title: "Name the Title",
};

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDate(date: string): boolean {
  const m = DATE_RE.exec(date);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return d.toISOString().slice(0, 10) === date;
}

function utcDay(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!) / 86_400_000;
}

export function addDays(date: string, n: number): string {
  return new Date((utcDay(date) + n) * 86_400_000).toISOString().slice(0, 10);
}

/** Today's date in the Tome timezone, as YYYY-MM-DD. */
export function tomeToday(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TOME_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Seconds until the next Tome midnight (for the "next puzzle in" timer). */
export function secondsUntilNextDay(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TOME_TIMEZONE,
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) =>
    Number(parts.find((p) => p.type === t)?.value ?? 0);
  return 86_400 - (get("hour") * 3600 + get("minute") * 60 + get("second"));
}

export function puzzleNumber(date: string): number {
  return utcDay(date) - utcDay(PUZZLE_EPOCH) + 1;
}

export function modeForDate(date: string): PuzzleMode {
  const weekday = new Date(utcDay(date) * 86_400_000).getUTCDay();
  return WEEKLY_ROTATION[weekday]!;
}
