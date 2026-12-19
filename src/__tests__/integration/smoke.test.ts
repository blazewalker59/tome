import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./_helpers";
import { dbFromD1 } from "@/db/client";
import { users } from "@/db/schema";

beforeEach(async () => {
  await resetDb();
});

describe("D1 test harness", () => {
  it("applies the real drizzle migrations, and only the Tome tables", async () => {
    const tables = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations' ORDER BY name",
    ).all<{ name: string }>();
    expect(tables.results.map((r) => r.name)).toEqual([
      "accounts",
      "book_readers",
      "books",
      "cards",
      "daily_plays",
      "daily_puzzles",
      "packs",
      "sessions",
      "set_books",
      "sets",
      "users",
      "verifications",
    ]);
  });

  it("round-trips through the app's own Drizzle client", async () => {
    const db = dbFromD1(env.DB);
    await db.insert(users).values({
      id: "u1",
      name: "Test",
      email: "t@example.test",
      username: "test",
    });
    const rows = await db.select().from(users);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.emailVerified).toBe(false);
    expect(rows[0]!.createdAt).toBeInstanceOf(Date);
  });
});
