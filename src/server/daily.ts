/**
 * Daily puzzle server functions (thin wrappers; logic in ./impl/daily.ts,
 * which documents the day boundary, the reveal gate and the admin demo path).
 */

import { createServerFn } from "@tanstack/react-start";
import { getDb } from "@/db/client";
import { parseDemo, parsePlay } from "@/server/daily-input";
import {
  finishDaily,
  playDaily,
  saveDailyBooks,
  viewDaily,
} from "@/server/impl/daily";
import { withErrorLogging } from "@/server/_shared";

export type { DemoParams } from "@/server/daily-input";
export type {
  BoardBook,
  DailyView,
  PlayView,
  RevealView,
  WordPlay,
} from "@/server/impl/daily";

// ─────────────────────────────────────────────────────────────────────────────

export const getDailyFn = createServerFn({ method: "GET" })
  .validator((raw: unknown) => ({
    demo: parseDemo((raw as { demo?: unknown } | undefined)?.demo),
  }))
  .handler(
    withErrorLogging("getDailyFn", async ({ data }) =>
      viewDaily(await getDb(), data.demo),
    ),
  );

export const playDailyFn = createServerFn({ method: "POST" })
  .validator(parsePlay)
  .handler(
    withErrorLogging("playDailyFn", async ({ data }) =>
      playDaily(await getDb(), data),
    ),
  );

export const finishDailyFn = createServerFn({ method: "POST" })
  .validator(parsePlay)
  .handler(
    withErrorLogging("finishDailyFn", async ({ data }) =>
      finishDaily(await getDb(), data),
    ),
  );

export const saveDailyBooksFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => {
    const r = (raw ?? {}) as { readIds?: unknown; demo?: unknown };
    const readIds = Array.isArray(r.readIds)
      ? r.readIds.filter(Number.isInteger)
      : [];
    return { readIds: readIds as Array<number>, demo: parseDemo(r.demo) };
  })
  .handler(
    withErrorLogging("saveDailyBooksFn", async ({ data }) =>
      saveDailyBooks(await getDb(), data),
    ),
  );
