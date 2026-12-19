import { env } from "cloudflare:test";
import type { Database } from "@/db/client";
import type { Rarity } from "@/db/schema";
import { dbFromD1, setWorkerEnv } from "@/db/client";
import { books, users } from "@/db/schema";

/**
 * Shared fixtures for the D1 integration tests (real D1, in workerd, with
 * the same ./drizzle migrations production applies).
 */
export function testDb(): Database {
  setWorkerEnv({ DB: env.DB });
  return dbFromD1(env.DB);
}

/** Child-before-parent so foreign keys resolve. */
const TABLES_CHILD_FIRST = [
  "daily_plays",
  "daily_puzzles",
  "packs",
  "cards",
  "book_readers",
  "sessions",
  "accounts",
  "verifications",
  "books",
  "users",
] as const;

/** Storage is isolated per test FILE, so tests empty the tables themselves. */
export async function resetDb(): Promise<void> {
  await env.DB.batch(
    TABLES_CHILD_FIRST.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)),
  );
}

export async function seedUser(db: Database, id = "reader-1"): Promise<string> {
  await db
    .insert(users)
    .values({ id, name: id, email: `${id}@example.test`, username: id });
  return id;
}

/** Insert `n` pool books with ids 1..n (ratings and readership spread out). */
export async function seedBooks(
  db: Database,
  n: number,
  opts: { inPool?: boolean; rarity?: Rarity; startId?: number } = {},
): Promise<Array<number>> {
  const start = opts.startId ?? 1;
  const ids = Array.from({ length: n }, (_, i) => start + i);
  const genres = [
    "fantasy",
    "romance",
    "science-fiction",
    "literary-fiction",
    "nonfiction",
    "mystery",
  ];
  for (const id of ids) {
    await db.insert(books).values({
      id,
      title: `Book ${id}`,
      authors: [`Author ${id}`],
      authorsText: `author ${id}`,
      coverUrl: `https://assets.hardcover.app/${id}.jpg`,
      genre: genres[id % genres.length]!,
      rating: 3.4 + ((id * 37) % 140) / 100,
      ratingsCount: 200 + id,
      readersCount: 1000 + ((id * 53) % 900),
      rarity: opts.rarity ?? "common",
      inPool: opts.inPool ?? true,
    });
  }
  return ids;
}
