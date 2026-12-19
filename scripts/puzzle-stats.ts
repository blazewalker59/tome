/**
 * Generator stats per mode over a run of days.
 *
 *   bun run puzzle:stats                          # 30 days of each mode
 *   bun run puzzle:stats -- --days 365 --from 2027-01-01
 *
 * Uses the committed Hardcover fixture pool (no network, no database). Every
 * mode is generated for every day (not just its rotation day) so each gets
 * the full sample.
 */

import fixture from "../fixtures/hardcover-catalog.json" with { type: "json" };
import { poolFromRaw } from "../src/lib/catalog/pool";
import { generatePuzzle, ratingPool } from "../src/lib/puzzle/index";
import { WEEKLY_ROTATION, addDays } from "../src/lib/puzzle/schedule";
import { formatCents } from "../src/lib/puzzle/trio";
import type {
  PuzzleMode,
  TrioPuzzle,
  WordPuzzle,
} from "../src/lib/puzzle/types";
import type { HardcoverBookRaw } from "../src/lib/catalog/hardcover-map";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const from = flag("--from") ?? "2026-12-21";
const days = Number(flag("--days") ?? 30);

const pool = poolFromRaw(fixture.books as Array<HardcoverBookRaw>);
const median = (xs: Array<number>) =>
  [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const pct = (n: number) => `${Math.round((n / days) * 100)}%`;

console.log(
  `Pool: ${pool.length} books (${ratingPool(pool).length} with ≥100 ratings for rating modes). ${days} days from ${from}.\n`,
);
console.log(`Weekly rotation (Sun→Sat): ${WEEKLY_ROTATION.join(" · ")}\n`);
console.log(
  "| mode | gap to runner-up (min / median / max) | spread median | boards drawn (median / max) | fallbacks | answer in top / bottom half | ms/day |",
);
console.log("|---|---|---|---|---|---|---|");

const trioModes: Array<PuzzleMode> = [
  "highest",
  "lowest",
  "middle",
  "closest",
  "exact",
];
for (const mode of trioModes) {
  const gaps: Array<number> = [];
  const spreads: Array<number> = [];
  const attempts: Array<number> = [];
  let relaxed = 0;
  let top = 0;
  const t0 = performance.now();
  for (let i = 0; i < days; i++) {
    const p = generatePuzzle(addDays(from, i), pool, { mode }) as TrioPuzzle;
    gaps.push(p.stats.gapCents);
    spreads.push(p.stats.spreadCents);
    attempts.push(p.stats.attempts);
    if (p.stats.relaxed) relaxed++;
    if (p.stats.rankFromTop < 455 / 2) top++;
  }
  const ms = (performance.now() - t0) / days;
  const unit =
    mode === "exact"
      ? "¢ avg"
      : mode === "closest"
        ? "¢ (4th vs 3rd nearest)"
        : "¢ boundary rating";
  console.log(
    `| ${mode} | ${Math.min(...gaps)} / ${median(gaps)} / ${Math.max(...gaps)} ${unit} | ${formatCents(median(spreads))} | ${median(attempts)} / ${Math.max(...attempts)} | ${relaxed} | ${pct(top)} / ${pct(days - top)} | ${ms.toFixed(1)} |`,
  );
}

console.log(
  "\n| word mode | distinct answers | candidates | letters (median) | distinct letters (median) | clues (median) |",
);
console.log("|---|---|---|---|---|---|");
for (const mode of ["author", "title"] as const) {
  const answers = new Set<string>();
  const letters: Array<number> = [];
  const distinct: Array<number> = [];
  const clues: Array<number> = [];
  let candidates = 0;
  const exclude: Array<string> = [];
  for (let i = 0; i < days; i++) {
    const p = generatePuzzle(addDays(from, i), pool, {
      mode,
      exclude,
    }) as WordPuzzle;
    answers.add(p.answer);
    exclude.push(mode === "author" ? p.answer : String(p.revealBookIds[0]));
    letters.push(p.stats.letters);
    distinct.push(p.stats.distinctLetters);
    clues.push(p.clues.length);
    candidates = p.stats.candidates;
  }
  console.log(
    `| ${mode} | ${answers.size} | ${candidates} | ${median(letters)} | ${median(distinct)} | ${median(clues)} |`,
  );
}
