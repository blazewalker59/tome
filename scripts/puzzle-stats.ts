/**
 * Print generator stats for a run of seeded days.
 *
 *   bun run puzzle:stats                       # 30 days from 2026-12-01
 *   bun run puzzle:stats -- --from 2027-01-01 --days 90
 *
 * Reads the committed snapshot; no network, no database.
 */

import snapshot from "../src/server/puzzle/snapshot.json" with { type: "json" };
import {
  BOARD_SIZE,
  formatCents,
  generatePuzzle,
  toCents,
} from "../src/lib/puzzle/generate";
import type { Difficulty, PuzzleBook } from "../src/lib/puzzle/generate";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const from = flag("--from") ?? "2026-12-01";
const days = Number(flag("--days") ?? 30);
const pool = snapshot.books as Array<PuzzleBook>;

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const rows: Array<Array<string | number>> = [];
const byDiff = new Map<
  Difficulty,
  Array<{ gap: number; near: number; attempts: number; spread: number }>
>();
const bookUse = new Map<string, number>();
let relaxedDays = 0;
const t0 = performance.now();
for (let i = 0; i < days; i++) {
  const date = addDays(from, i);
  const p = generatePuzzle(date, pool);
  const answer = p.books.filter((b) => p.answerIds.includes(b.id));
  rows.push([
    date,
    `#${p.number}`,
    p.difficulty,
    formatCents(p.targetCents),
    p.stats.gapCents,
    p.stats.nearMisses,
    p.stats.rankFromTop,
    formatCents(p.stats.spreadCents),
    p.stats.attempts,
    new Set(p.books.map((b) => b.genre)).size,
    answer.map((b) => formatCents(toCents(b.rating))).join(" "),
  ]);
  const list = byDiff.get(p.difficulty) ?? [];
  list.push({
    gap: p.stats.gapCents,
    near: p.stats.nearMisses,
    attempts: p.stats.attempts,
    spread: p.stats.spreadCents,
  });
  byDiff.set(p.difficulty, list);
  if (p.stats.relaxed) relaxedDays++;
  for (const b of p.books) bookUse.set(b.id, (bookUse.get(b.id) ?? 0) + 1);
}
const ms = performance.now() - t0;

const header = [
  "date",
  "no",
  "difficulty",
  "target",
  "gap¢",
  "near±5¢",
  "rank/455",
  "spread",
  "boards",
  "genres",
  "answer ratings",
];
console.log(`| ${header.join(" | ")} |`);
console.log(`|${header.map(() => "---").join("|")}|`);
for (const r of rows) console.log(`| ${r.join(" | ")} |`);

const median = (xs: Array<number>) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
};
console.log(
  "\n| difficulty | days | near±5¢ min/median/max | gap¢ min/median | spread median | boards drawn median/max |",
);
console.log("|---|---|---|---|---|---|");
for (const d of ["easy", "medium", "hard"] as const) {
  const l = byDiff.get(d) ?? [];
  if (l.length === 0) continue;
  const near = l.map((x) => x.near);
  const gap = l.map((x) => x.gap);
  console.log(
    `| ${d} | ${l.length} | ${Math.min(...near)}/${median(near)}/${Math.max(...near)} | ${Math.min(...gap)}/${median(gap)} | ${formatCents(median(l.map((x) => x.spread)))} | ${median(l.map((x) => x.attempts))}/${Math.max(...l.map((x) => x.attempts))} |`,
  );
}
const uses = [...bookUse.values()];
console.log(
  `\npool ${pool.length} books · ${bookUse.size} appeared at least once over ${days} days · ` +
    `max appearances ${Math.max(...uses)} (${((Math.max(...uses) / days) * 100).toFixed(0)}% of days) · ` +
    `relaxed fallbacks ${relaxedDays} · board ${BOARD_SIZE} · total generation ${ms.toFixed(0)} ms (${(ms / days).toFixed(1)} ms/day)`,
);
