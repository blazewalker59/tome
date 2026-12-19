/**
 * Seed the LOCAL D1 catalog from the committed Hardcover fixture.
 *
 *   bun run db:seed-local
 *
 * Runs the fixture through the same mapper the production reseed uses
 * (`toBookRow` → `selectPool` → `assignRarities`) and applies it with
 * `wrangler d1 execute --local`. There is no remote mode: production is
 * seeded from the live Hardcover API through /admin, inside the Worker.
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fixture from "../fixtures/hardcover-catalog.json" with { type: "json" };
import {
  assignRarities,
  rarityFor,
  rarityThresholds,
  selectPool,
  toBookRow,
} from "../src/lib/catalog/hardcover-map";
import type {
  BookRow,
  HardcoverBookRaw,
} from "../src/lib/catalog/hardcover-map";

if (process.argv.includes("--remote") || process.argv.includes("--prod")) {
  console.error("seed-local only ever targets the local D1.");
  process.exit(1);
}

const rows = (fixture.books as Array<HardcoverBookRaw>)
  .map(toBookRow)
  .filter((r): r is BookRow => r !== null);
const pool = selectPool(rows);
const poolRows = rows.filter((r) => pool.has(r.id));
const rarities = assignRarities(poolRows);
const thresholds = rarityThresholds(poolRows.map((r) => r.readersCount));

const q = (v: unknown): string => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "1" : "0";
  return `'${String(v).replace(/'/g, "''")}'`;
};

const sql = rows.map((r) => {
  const rarity = rarities.get(r.id) ?? rarityFor(r.readersCount, thresholds);
  const cols = {
    id: r.id,
    slug: r.slug,
    title: r.title,
    authors: JSON.stringify(r.authors),
    authors_text: r.authorsText,
    cover_url: r.coverUrl,
    description: r.description,
    pages: r.pages,
    release_year: r.releaseYear,
    genre: r.genre,
    moods: JSON.stringify(r.moods),
    rating: r.rating,
    ratings_count: r.ratingsCount,
    readers_count: r.readersCount,
    rarity,
    in_pool: pool.has(r.id),
  };
  return `INSERT OR REPLACE INTO books (${Object.keys(cols).join(", ")}) VALUES (${Object.values(cols).map(q).join(", ")});`;
});

const dir = mkdtempSync(join(tmpdir(), "tome-seed-"));
const file = join(dir, "seed.sql");
writeFileSync(file, sql.join("\n") + "\n");
const res = spawnSync(
  "bunx",
  ["wrangler", "d1", "execute", "tome-db", "--local", `--file=${file}`],
  {
    stdio: ["ignore", "ignore", "inherit"],
  },
);
if (res.status !== 0) process.exit(res.status ?? 1);
console.log(`Seeded local D1: ${rows.length} books, ${pool.size} in pool.`);
