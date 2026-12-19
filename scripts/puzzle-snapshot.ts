/**
 * Build the daily puzzle's offline book snapshot.
 *
 *   bun run puzzle:snapshot                         # live Hardcover API (needs HARDCOVER_API_TOKEN)
 *   bun run puzzle:snapshot -- --pages 5            # 5 × 100 most-rated books
 *   bun run puzzle:snapshot -- --d1-export <file>   # from Tome's cached Hardcover rows
 *
 * Live mode goes through `fetchRatedBooks` in src/server/hardcover.ts — the
 * same client, token lookup, FIFO queue and 1.1 s spacing as ingest — so a
 * 5-page run is 5 requests. The token is read from `.env.local` or
 * `.dev.vars` (both gitignored) and never printed.
 *
 * `--d1-export` takes the JSON that
 *   wrangler d1 execute tome-db --remote --json --command "SELECT hardcover_id,
 *     title, authors, cover_url, genre, ratings_count, average_rating,
 *     json_extract(raw_metadata,'$.book.rating') AS hc_rating, published_year
 *     FROM books WHERE deleted_at IS NULL"
 * prints. That is a read-only SELECT; every value in it came from Hardcover
 * at ingest except `genre`, which Tome curated. Use it when no token is
 * available.
 *
 * Writes src/server/puzzle/snapshot.json (server-only: it holds the hidden
 * ratings, so it must never be imported by client code).
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { config as loadEnv } from "dotenv";
import {
  ATTRIBUTION,
  DEFAULT_MIN_RATINGS,
  authorsFromContributions,
  buildSnapshotBooks,
  genreFromTags,
} from "../src/lib/puzzle/snapshot";
import type { PuzzleSnapshot, RawCandidate } from "../src/lib/puzzle/snapshot";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ path: ".dev.vars", quiet: true });

const OUT = "src/server/puzzle/snapshot.json";
const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const minRatings = Number(flag("--min-ratings") ?? DEFAULT_MIN_RATINGS);
const d1Export = flag("--d1-export");

async function fromHardcover(): Promise<Array<RawCandidate>> {
  if (!process.env.HARDCOVER_API_TOKEN) {
    throw new Error(
      "HARDCOVER_API_TOKEN is not set. Put it in .env.local or .dev.vars, or use --d1-export.",
    );
  }
  const { fetchRatedBooks } = await import("../src/server/hardcover");
  const pages = Number(flag("--pages") ?? 4);
  const raws: Array<RawCandidate> = [];
  for (let page = 0; page < pages; page++) {
    const books = await fetchRatedBooks({
      minRatings,
      limit: 100,
      offset: page * 100,
    });
    console.log(`page ${page + 1}/${pages}: ${books.length} books`);
    for (const b of books) {
      raws.push({
        hardcoverId: b.id,
        title: b.title,
        authors: authorsFromContributions(b.contributions),
        coverUrl: b.cached_image?.url ?? b.image?.url ?? null,
        genre: genreFromTags(b.cached_tags),
        rating: b.rating,
        ratingsCount: b.ratings_count,
        year: b.release_year ?? null,
      });
    }
    if (books.length < 100) break;
  }
  return raws;
}

function fromD1Export(file: string): Array<RawCandidate> {
  const parsed = JSON.parse(readFileSync(file, "utf8")) as Array<{
    results: Array<Record<string, unknown>>;
  }>;
  return parsed[0]!.results.map((r) => ({
    hardcoverId: Number(r.hardcover_id),
    title: r.title as string,
    authors: JSON.parse((r.authors as string | null) ?? "[]") as Array<string>,
    coverUrl: r.cover_url as string | null,
    genre: r.genre as string,
    // Prefer Hardcover's full-precision rating from the raw payload.
    rating: (r.hc_rating ?? r.average_rating) as string | number | null,
    ratingsCount: r.ratings_count as number,
    year: (r.published_year as number | null) ?? null,
  }));
}

const raws = d1Export ? fromD1Export(d1Export) : await fromHardcover();
const books = buildSnapshotBooks(raws, minRatings);
const snapshot: PuzzleSnapshot = {
  source: d1Export ? "tome-d1-hardcover-cache" : "hardcover-api",
  generatedAt: new Date().toISOString(),
  minRatings,
  attribution: ATTRIBUTION,
  books,
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(snapshot, null, 2) + "\n");
// Keep `fmt:check` green after a refresh.
spawnSync("bunx", ["prettier", "--write", "--log-level", "warn", OUT]);

const genres = new Map<string, number>();
for (const b of books) genres.set(b.genre, (genres.get(b.genre) ?? 0) + 1);
const ratings = books.map((b) => b.rating).sort((a, b) => a - b);
console.log(
  `wrote ${OUT}: ${books.length} books (of ${raws.length} candidates, min ${minRatings} ratings)\n` +
    `ratings ${ratings[0]?.toFixed(2)}–${ratings.at(-1)?.toFixed(2)}, median ${ratings[Math.floor(ratings.length / 2)]?.toFixed(2)}\n` +
    `genres ${[...genres].map(([g, n]) => `${g} ${n}`).join(", ")}`,
);
