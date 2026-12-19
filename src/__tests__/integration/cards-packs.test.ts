import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { resetDb, seedBooks, seedSet, seedUser, testDb } from "./_helpers";
import { bookReaders, cards, packs } from "@/db/schema";
import { addCards, applyCardAction } from "@/lib/cards/store";
import { grantPack, openPack, unopenedPacks } from "@/lib/packs/store";
import { mulberry32 } from "@/lib/puzzle/rng";
import { grantMilestones, progressFor } from "@/lib/sets/store";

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

  it("a daily/puzzle pack is opened from the set you pick", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 20);
    await seedSet(db, "alpha", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    await seedSet(db, "beta", [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    await grantPack(db, u, "daily", "d1");
    const [pack] = await unopenedPacks(db, u);
    await expect(openPack(db, u, pack!.id, mulberry32(1))).rejects.toThrow(
      /Pick a set/,
    );
    await expect(
      openPack(db, u, pack!.id, mulberry32(1), { setSlug: "nope" }),
    ).rejects.toThrow(/No such set/);

    const opened = await openPack(db, u, pack!.id, mulberry32(1), {
      setSlug: "beta",
    });
    expect(opened.fresh).toBe(true);
    expect(opened.setSlug).toBe("beta");
    expect(opened.pulls).toHaveLength(5);
    expect(new Set(opened.pulls.map((p) => p.bookId)).size).toBe(5);
    expect(opened.pulls.some((p) => p.finish !== "standard")).toBe(true);
    for (const p of opened.pulls) {
      expect(p.bookId).toBeGreaterThan(10);
      expect(p.outcome).toBe("new");
      expect(await card(u, p.bookId)).toMatchObject({
        state: "proof",
        source: "pack",
        sourceRef: pack!.id,
        finish: p.finish,
        polish: 0,
      });
    }
    const [row] = await db.select().from(packs).where(eq(packs.id, pack!.id));
    expect(row).toMatchObject({ setSlug: "beta" });
    expect(row!.pulls).toEqual(opened.pulls);
    expect(await unopenedPacks(db, u)).toHaveLength(0);
  });

  it("duplicates make your copy better, never a second card", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 5);
    await seedSet(db, "tiny", [1, 2, 3, 4, 5]);
    await addCards(
      db,
      u,
      [1, 2, 3, 4, 5].map((bookId) => ({
        bookId,
        state: "proof" as const,
        source: "daily" as const,
      })),
      { upgrade: false },
    );
    // Two polish already: any pull now raises every copy a tier at least.
    await db.update(cards).set({ polish: 2 }).where(eq(cards.userId, u));
    await grantPack(db, u, "puzzle", "d1");
    const [pack] = await unopenedPacks(db, u);
    const opened = await openPack(db, u, pack!.id, mulberry32(5), {
      setSlug: "tiny",
    });
    expect(opened.pulls.every((p) => p.outcome === "upgraded")).toBe(true);
    const mine = await db.select().from(cards).where(eq(cards.userId, u));
    expect(mine).toHaveLength(5);
    for (const c of mine) {
      expect(c.finish).not.toBe("standard");
      expect(c.polish).toBe(0);
      expect(c.source).toBe("daily"); // origin is kept
    }
  });

  it("a duplicate at the same finish adds one polish", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 5);
    await seedSet(db, "tiny", [1, 2, 3, 4, 5]);
    await addCards(
      db,
      u,
      [1, 2, 3, 4, 5].map((bookId) => ({
        bookId,
        state: "proof" as const,
        source: "daily" as const,
      })),
      { upgrade: false },
    );
    await db.update(cards).set({ finish: "foil" }).where(eq(cards.userId, u));
    await grantPack(db, u, "puzzle", "d1");
    const [pack] = await unopenedPacks(db, u);
    const opened = await openPack(db, u, pack!.id, mulberry32(8), {
      setSlug: "tiny",
    });
    for (const p of opened.pulls) {
      const c = (await card(u, p.bookId))!;
      if (p.outcome === "polished")
        expect(c).toMatchObject({ finish: "foil", polish: 1 });
      if (p.outcome === "upgraded")
        expect(["holo", "mythic"]).toContain(c.finish);
    }
  });

  it("opening twice (even concurrently) returns the same cards once", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 20);
    await seedSet(
      db,
      "alpha",
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    await grantPack(db, u, "puzzle", "d1");
    const [pack] = await unopenedPacks(db, u);
    const [a, b] = await Promise.all([
      openPack(db, u, pack!.id, mulberry32(1), { setSlug: "alpha" }),
      openPack(db, u, pack!.id, mulberry32(2), { setSlug: "alpha" }),
    ]);
    expect(a.pulls).toEqual(b.pulls);
    expect([a.fresh, b.fresh].filter(Boolean)).toHaveLength(1);
    const mine = await db.select().from(cards).where(eq(cards.userId, u));
    expect(mine).toHaveLength(5);
  });

  it("a First Edition presses your own imported books at Foil or better", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 6);
    await addCards(
      db,
      u,
      [4, 5, 6].map((bookId) => ({
        bookId,
        state: "bound" as const,
        source: "import" as const,
      })),
      { upgrade: true },
    );
    await grantPack(db, u, "first_edition", "import", { bookIds: [4, 5, 6] });
    const [pack] = await db.select().from(packs).where(eq(packs.userId, u));
    const opened = await openPack(db, u, pack!.id, mulberry32(1));
    expect(opened.pulls.map((p) => p.bookId)).toEqual([4, 5, 6]);
    const mine = await db.select().from(cards).where(eq(cards.userId, u));
    expect(mine).toHaveLength(3);
    for (const c of mine) expect(c.finish).not.toBe("standard");
  });

  it("set milestones grant one bonus pack each, with a better hit", async () => {
    const db = testDb();
    const u = await seedUser(db);
    await seedBooks(db, 8);
    await seedSet(db, "eight", [1, 2, 3, 4, 5, 6, 7, 8]);
    await addCards(
      db,
      u,
      [1, 2].map((bookId) => ({
        bookId,
        state: "bound" as const,
        source: "import" as const,
      })),
      { upgrade: true },
    );
    expect(await grantMilestones(db, u)).toBe(1); // 25% (imports count)
    expect(await grantMilestones(db, u)).toBe(0); // idempotent
    await addCards(
      db,
      u,
      [3, 4].map((bookId) => ({
        bookId,
        state: "proof" as const,
        source: "daily" as const,
      })),
      { upgrade: false },
    );
    expect(await grantMilestones(db, u)).toBe(1); // 50% (kept puzzle books count)
    const rewards = (await unopenedPacks(db, u)).filter(
      (p) => p.kind === "reward",
    );
    expect(rewards.map((p) => [p.setSlug, p.hitFloor, p.ref]).sort()).toEqual([
      ["eight", "foil", "eight:25"],
      ["eight", "holo", "eight:50"],
    ]);
    // A reward pack already knows its set and honours its floor.
    const r = rewards.find((p) => p.hitFloor === "holo")!;
    const opened = await openPack(db, u, r.id, mulberry32(4));
    expect(opened.setSlug).toBe("eight");
    expect(
      opened.pulls.some((p) => p.finish === "holo" || p.finish === "mythic"),
    ).toBe(true);
    const progress = await progressFor(db, u);
    expect(progress[0]!.completion.owned).toBeGreaterThanOrEqual(4);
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
