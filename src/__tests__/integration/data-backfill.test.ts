import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { resetDb, testDb } from "./_helpers";
import type { Database } from "@/db/client";
import { books, packs } from "@/db/schema";
import { setAuthors } from "@/db/authors";

/**
 * drizzle/0001_restore_pack_art_and_uncurated_genres.sql is a data-only
 * migration for production rows. The suite applies it to an empty database,
 * where it must be a no-op; here we seed rows in their pre-migration
 * production state and run its statements again — twice — to pin that it
 * fixes exactly those rows, leaves curated/admin-chosen values alone, and is
 * idempotent.
 */
const MIGRATION = "0001_restore_pack_art_and_uncurated_genres.sql";

async function runMigration() {
  const m = env.TEST_MIGRATIONS.find((x) => x.name === MIGRATION);
  if (!m) throw new Error(`${MIGRATION} not found`);
  for (const q of m.queries) await env.DB.prepare(q).run();
}

let db: Database;
let seq = 0;

async function book(
  hardcoverId: number,
  genre: string,
  authors: Array<string>,
) {
  const id = `b-${++seq}`;
  await db.insert(books).values({
    id,
    hardcoverId,
    title: id,
    ...setAuthors(authors),
    genre,
    rarity: "common",
  });
  return id;
}

async function pack(slug: string, coverImageUrl: string | null) {
  await db.insert(packs).values({
    id: `p-${slug}`,
    slug,
    name: slug,
    creatorId: null,
    isPublic: true,
    coverImageUrl,
  });
}

const get = async (id: string) =>
  (await db.select().from(books).where(eq(books.id, id)))[0]!;
const cover = async (slug: string) =>
  (await db.select().from(packs).where(eq(packs.slug, slug)))[0]!.coverImageUrl;

beforeEach(async () => {
  db = testDb();
  await resetDb();
});

describe(MIGRATION, () => {
  it("self-hosts starter art, curates sentinel genres and restores the dropped author — idempotently", async () => {
    await pack(
      "modern-fantasy-starter",
      "https://cdn.midjourney.com/f6095330-0502-4033-88e1-b8eaab4e27f5/0_2.png",
    );
    await pack(
      "modern-romance-starter",
      "https://example.test/admin-picked.png",
    );
    await pack("modern-sci-fi-starter", null);
    const wayOfKings = await book(386446, "unknown", ["Brandon Sanderson"]);
    const hailMary = await book(427578, "unknown", ["Andy Weir"]);
    const curated = await book(369692, "epic-fantasy", ["Brandon Sanderson"]);
    const otherUnknown = await book(999999, "unknown", ["Someone"]);
    const nickel = await book(430515, "literary-fiction", []);

    await runMigration();
    await runMigration();

    expect(await cover("modern-fantasy-starter")).toBe(
      "/packs/modern-fantasy-starter.9293bec0.webp",
    );
    // An admin's own choice, and packs without art, are not touched.
    expect(await cover("modern-romance-starter")).toBe(
      "https://example.test/admin-picked.png",
    );
    expect(await cover("modern-sci-fi-starter")).toBeNull();

    expect((await get(wayOfKings)).genre).toBe("fantasy");
    expect((await get(hailMary)).genre).toBe("science-fiction");
    expect((await get(curated)).genre).toBe("epic-fantasy");
    expect((await get(otherUnknown)).genre).toBe("unknown");

    const n = await get(nickel);
    expect(n.authors).toEqual(["Colson Whitehead"]);
    expect(n.authorsText).toBe("colson whitehead");
  });
});
