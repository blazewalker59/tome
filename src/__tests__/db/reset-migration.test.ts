import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The sets migration carries a one-time product reset (authorised by the
 * owner). Pin exactly what it clears and what it must never touch.
 */
const sql = readFileSync("drizzle/0001_sets_and_finishes.sql", "utf8");
const statements = sql
  .split("--> statement-breakpoint")
  .map((s) => s.replace(/--.*$/gm, "").trim())
  .filter(Boolean);

describe("0001 reset", () => {
  it("clears cards, packs, reader numbers and puzzle plays", () => {
    for (const t of ["cards", "packs", "book_readers", "daily_plays"])
      expect(statements).toContain(`DELETE FROM \`${t}\`;`);
  });

  it("resets onboarding but keeps the account", () => {
    expect(statements).toContain("UPDATE `users` SET `imported_at` = NULL;");
  });

  it("never deletes accounts, sessions or the catalog", () => {
    for (const t of [
      "users",
      "sessions",
      "accounts",
      "verifications",
      "books",
      "daily_puzzles",
    ])
      expect(sql).not.toMatch(new RegExp(`DELETE FROM \`${t}\``));
    expect(sql).not.toMatch(/DROP TABLE/i);
  });

  it("removes the old readership rarity entirely", () => {
    expect(statements).toContain("ALTER TABLE `books` DROP COLUMN `rarity`;");
  });
});

describe("0002 stub cleanup", () => {
  const sql2 = readFileSync("drizzle/0002_drop_stub_editions.sql", "utf8");

  it("only targets the three stub editions, and only when unused", () => {
    expect(sql2).toMatch(/`id` IN \(551960, 716295, 1121992\)/);
    for (const t of ["cards", "set_books", "book_readers"])
      expect(sql2).toContain(`NOT IN (SELECT \`book_id\` FROM \`${t}\`)`);
    expect(sql2).toContain("`in_pool` = 0");
    expect(sql2.match(/DELETE FROM/g)).toHaveLength(1);
  });
});
