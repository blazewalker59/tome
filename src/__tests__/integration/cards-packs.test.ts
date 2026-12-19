import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { resetDb, seedBooks, seedUser, testDb } from "./_helpers";
import { bookReaders, cards, packs } from "@/db/schema";
import { addCards, applyCardAction } from "@/lib/cards/store";
import { grantPack, openPack, unopenedPacks } from "@/lib/packs/store";
import { mulberry32 } from "@/lib/puzzle/rng";

beforeEach(async () => {
  await resetDb();
});

async function card(userId: string, bookId: number) {
  const db = testDb();
  const [row] = await db
    .select()
    .from(cards)
    .where(and(eq(cards.userId, userId), eq(cards.bookId, bookId)));
  return row;
}

describe("card transitions", () => {
  it("proof → reading → bound, with a reader number and the rating", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 3);
    await addCards(db, u, [{ bookId: 1, state: "proof", source: "pack" }], {
      upgrade: false,
    });
    expect(await applyCardAction(db, u, 1, { type: "start" })).toBe(true);
    expect((await card(u, 1))!.state).toBe("reading");
    expect(await applyCardAction(db, u, 1, { type: "finish", rating: 5 })).toBe(
      true,
    );
    const c = (await card(u, 1))!;
    expect(c).toMatchObject({
      state: "bound",
      readerNumber: 1,
      rating: 5,
      preTome: false,
    });
    expect(c.boundAt).toBeInstanceOf(Date);
  });

  it("'I'd already read it' binds as pre-Tome and undated", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 1);
    await addCards(db, u, [{ bookId: 1, state: "proof", source: "daily" }], {
      upgrade: false,
    });
    await applyCardAction(db, u, 1, { type: "readBefore", rating: null });
    expect(await card(u, 1)).toMatchObject({
      state: "bound",
      preTome: true,
      boundAt: null,
      readerNumber: 1,
    });
  });

  it("bound is permanent: start/finish again are no-ops; re-rating works", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 1);
    await addCards(
      db,
      u,
      [{ bookId: 1, state: "bound", source: "import", preTome: true }],
      { upgrade: true },
    );
    expect(await applyCardAction(db, u, 1, { type: "start" })).toBe(false);
    expect(await applyCardAction(db, u, 1, { type: "finish", rating: 2 })).toBe(
      false,
    );
    expect(await applyCardAction(db, u, 1, { type: "rate", rating: 4.5 })).toBe(
      true,
    );
    expect(await card(u, 1)).toMatchObject({
      state: "bound",
      rating: 4.5,
      readerNumber: 1,
    });
  });

  it("reader numbers count readers per book, 1, 2, 3…", async () => {
    const db = testDb();
    await seedBooks(db, 2);
    for (const id of ["a", "b", "c"]) {
      await seedUser(db, id);
      await addCards(
        db,
        id,
        [{ bookId: 1, state: "bound", source: "import", preTome: true }],
        { upgrade: true },
      );
    }
    expect([
      (await card("a", 1))!.readerNumber,
      (await card("b", 1))!.readerNumber,
      (await card("c", 1))!.readerNumber,
    ]).toEqual([1, 2, 3]);
    const [counter] = await db
      .select()
      .from(bookReaders)
      .where(eq(bookReaders.bookId, 1));
    expect(counter!.count).toBe(3);
  });

  it("concurrent binds of the same book get unique, gapless numbers", async () => {
    const db = testDb();
    await seedBooks(db, 1);
    const ids = ["p", "q", "r", "s"];
    for (const id of ids) {
      await seedUser(db, id);
      await addCards(
        db,
        id,
        [{ bookId: 1, state: "reading", source: "pack" }],
        { upgrade: false },
      );
    }
    // Including two racing binds of ONE card: it must get one number.
    await Promise.all([
      ...ids.map((id) =>
        applyCardAction(db, id, 1, { type: "finish", rating: null }),
      ),
      applyCardAction(db, "p", 1, { type: "finish", rating: null }),
    ]);
    const numbers = await Promise.all(
      ids.map(async (id) => (await card(id, 1))!.readerNumber),
    );
    expect([...numbers].sort()).toEqual([1, 2, 3, 4]);
  });

  it("imports move cards forward, never back; packs never touch existing cards", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 2);
    await addCards(db, u, [{ bookId: 1, state: "reading", source: "pack" }], {
      upgrade: false,
    });
    await addCards(db, u, [{ bookId: 1, state: "proof", source: "import" }], {
      upgrade: true,
    });
    expect((await card(u, 1))!.state).toBe("reading");
    await addCards(
      db,
      u,
      [{ bookId: 1, state: "bound", source: "import", preTome: true }],
      { upgrade: true },
    );
    expect((await card(u, 1))!.state).toBe("bound");
    const created = await addCards(
      db,
      u,
      [
        { bookId: 1, state: "proof", source: "pack" },
        { bookId: 2, state: "proof", source: "pack" },
      ],
      { upgrade: false },
    );
    expect(created).toEqual([2]);
    expect((await card(u, 1))!.state).toBe("bound");
  });
});

describe("packs", () => {
  it("grants once per (user, kind, ref)", async () => {
    const db = testDb();
    const u = await seedUser(db);
    expect(await grantPack(db, u, "daily", "2026-12-18")).toBe(true);
    expect(await grantPack(db, u, "daily", "2026-12-18")).toBe(false);
    expect(await grantPack(db, u, "puzzle", "2026-12-18")).toBe(true);
    expect(await grantPack(db, u, "daily", "2026-12-19")).toBe(true);
    expect(await unopenedPacks(db, u)).toHaveLength(3);
  });

  it("opens with five distinct pool books the player didn't own, as unread proofs", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 12);
    await seedBooks(db, 5, { inPool: false, startId: 100 });
    await addCards(
      db,
      u,
      [1, 2, 3].map((bookId) => ({
        bookId,
        state: "bound" as const,
        source: "import" as const,
      })),
      { upgrade: true },
    );
    await grantPack(db, u, "daily", "d1");
    const [pack] = await unopenedPacks(db, u);
    const opened = await openPack(db, u, pack!.id, mulberry32(1));
    expect(opened.fresh).toBe(true);
    expect(new Set(opened.bookIds).size).toBe(5);
    for (const id of opened.bookIds) {
      expect(id).toBeGreaterThan(3); // not already owned
      expect(id).toBeLessThan(100); // pool only
      expect(await card(u, id)).toMatchObject({
        state: "proof",
        source: "pack",
        sourceRef: pack!.id,
      });
    }
    expect(await unopenedPacks(db, u)).toHaveLength(0);
  });

  it("opening twice (even concurrently) returns the same cards once", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 20);
    await grantPack(db, u, "puzzle", "d1");
    const [pack] = await unopenedPacks(db, u);
    const [a, b] = await Promise.all([
      openPack(db, u, pack!.id, mulberry32(1)),
      openPack(db, u, pack!.id, mulberry32(2)),
    ]);
    expect(a.bookIds).toEqual(b.bookIds);
    expect([a.fresh, b.fresh].filter(Boolean)).toHaveLength(1);
    const mine = await db.select().from(cards).where(eq(cards.userId, u));
    expect(mine).toHaveLength(5);
  });

  it("a First Edition opens its preset books without creating cards", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 6);
    await grantPack(db, u, "first_edition", "import", [4, 5, 6]);
    const [pack] = await db.select().from(packs).where(eq(packs.userId, u));
    const opened = await openPack(db, u, pack!.id, mulberry32(1));
    expect(opened.bookIds).toEqual([4, 5, 6]);
    expect(
      await db.select().from(cards).where(eq(cards.userId, u)),
    ).toHaveLength(0);
  });

  it("can't open someone else's pack", async () => {
    const db = testDb();
    const a = await seedUser(db, "a");
    await seedUser(db, "b");
    await seedBooks(db, 6);
    await grantPack(db, a, "daily", "d1");
    const [pack] = await unopenedPacks(db, a);
    await expect(openPack(db, "b", pack!.id, mulberry32(1))).rejects.toThrow(
      /No such pack/,
    );
  });
});
