import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { resetDb, seedBook, seedPack, seedUser, testDb } from "./_helpers";
import type { Database } from "@/db/client";
import { books, packBooks, packs } from "@/db/schema";
import { loadPackManifests } from "@/server/collection";
import { loadPreviewCovers } from "@/server/pack-previews";

/**
 * Pack manifests + booster preview covers, against real D1.
 *
 * The manifest query used to splice `creator_id is null or is_public = true`
 * into its AND as raw SQL without parentheses, so SQLite read it as
 * `(pack_id in (...) and creator_id is null) or is_public = true` and
 * returned every public pack's books for any request. These tests pin the
 * fixed precedence and the pack-position ordering the binder relies on.
 */

let db: Database;

beforeEach(async () => {
  db = testDb();
  await resetDb();
});

async function seedPackWith(
  id: string,
  bookIds: Array<string>,
  creatorId: string | null = null,
) {
  await seedPack(db, { id, slug: id, creatorId });
  for (const [position, bookId] of bookIds.entries()) {
    await db.insert(packBooks).values({ packId: id, bookId, position });
  }
}

describe("loadPackManifests", () => {
  it("returns only the requested packs, even when other public packs exist", async () => {
    await seedUser(db, { id: "creator" });
    await seedBook(db, { id: "a", title: "A" });
    await seedBook(db, { id: "b", title: "B" });
    await seedBook(db, { id: "c", title: "C" });
    await seedPackWith("editorial", ["a", "b"]);
    await seedPackWith("someone-elses", ["c"], "creator");

    const out = await loadPackManifests(db, ["editorial"]);

    expect(Object.keys(out)).toEqual(["editorial"]);
    expect(out.editorial!.books.map((b) => b.id)).toEqual(["a", "b"]);
  });

  it("orders books by pack position, not insertion or id order", async () => {
    await seedBook(db, { id: "z", title: "Z" });
    await seedBook(db, { id: "y", title: "Y" });
    await seedBook(db, { id: "x", title: "X" });
    await seedPack(db, { id: "p", slug: "p" });
    // Insert out of position order on purpose.
    await db
      .insert(packBooks)
      .values({ packId: "p", bookId: "x", position: 2 });
    await db
      .insert(packBooks)
      .values({ packId: "p", bookId: "z", position: 0 });
    await db
      .insert(packBooks)
      .values({ packId: "p", bookId: "y", position: 1 });

    const out = await loadPackManifests(db, ["p"]);

    expect(out.p!.books.map((b) => b.id)).toEqual(["z", "y", "x"]);
  });

  it("still excludes unpublished user drafts", async () => {
    await seedUser(db, { id: "creator" });
    await seedBook(db, { id: "a", title: "A" });
    await seedPackWith("draft", ["a"], "creator");
    await db
      .update(packs)
      .set({ isPublic: false })
      .where(eq(packs.id, "draft"));

    expect(await loadPackManifests(db, ["draft"])).toEqual({});
  });
});

describe("loadPreviewCovers", () => {
  it("takes the first three covers by position and skips missing or deleted ones", async () => {
    for (const id of ["b1", "b2", "b3", "b4", "b5"]) {
      await seedBook(db, { id, title: id });
      await db
        .update(books)
        .set({ coverUrl: `https://img.test/${id}.jpg` })
        .where(eq(books.id, id));
    }
    await db.update(books).set({ coverUrl: null }).where(eq(books.id, "b1"));
    await db
      .update(books)
      .set({ deletedAt: new Date() })
      .where(eq(books.id, "b2"));
    await seedPackWith("p", ["b1", "b2", "b3", "b4", "b5"]);

    const out = await loadPreviewCovers(db, ["p"]);

    expect(out.p).toEqual([
      "https://img.test/b3.jpg",
      "https://img.test/b4.jpg",
      "https://img.test/b5.jpg",
    ]);
  });

  it("returns an empty map for no packs without querying", async () => {
    expect(await loadPreviewCovers(db, [])).toEqual({});
  });
});
