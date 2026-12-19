/**
 * Model test: packs and reader numbers against a local D1, with calls
 * overlapping the way two requests from one browser (or two players) can.
 *
 * Each trial gets a fresh in-memory database (`./_d1.ts`: D1's API and batch
 * atomicity over bun:sqlite), migrated with the same `./drizzle` SQL wrangler
 * applies to production. Production functions run unmodified against it.
 *
 * Actions, over two users and four books:
 *   claim  grant a daily pack for one of two days (the once-per-day key)
 *   open   open the user's oldest unopened pack
 *   bind   mark a book read (creates the card if needed, then binds it)
 *
 * Invariants checked after every round:
 *   - at most one pack per (user, kind, day)
 *   - opened packs hold distinct books from the chosen set, and every one
 *     became a card exactly once (cards are keyed (user, book), so a double
 *     open or a duplicate pull can't create a second card)
 *   - every copy has a valid finish and 0–2 polish (duplicates upgrade or
 *     polish, never overflow)
 *   - reader numbers per book are exactly 1..N for its N bound cards, and
 *     the counter equals N: unique, gapless, never two for one card
 *
 *   bun run test:model
 */
import { readFileSync, readdirSync } from "node:fs";
import { unstable_splitSqlQuery } from "wrangler";
import { assert, choice, expect, host, test } from "@anomaly/tear/mbt";
import { localD1 } from "./_d1";
import type { Choice } from "@anomaly/tear/mbt";
import type { Database } from "@/db/client";
import { dbFromD1, setWorkerEnv } from "@/db/client";
import {
  FINISHES,
  bookReaders,
  books,
  cards,
  packs,
  setBooks,
  sets,
  users,
} from "@/db/schema";
import { addCards, applyCardAction } from "@/lib/cards/store";
import { grantPack, openPack, unopenedPacks } from "@/lib/packs/store";
import { mulberry32 } from "@/lib/puzzle/rng";

const USERS = ["u1", "u2"] as const;
const DAYS = ["2026-12-18", "2026-12-19"] as const;
const BOOKS = [1, 2, 3, 4] as const;
type User = (typeof USERS)[number];

type Act =
  | { op: "claim"; user: User; day: (typeof DAYS)[number] }
  | { op: "open"; user: User }
  | { op: "bind"; user: User; book: number };

interface Snap {
  packKeys: Array<string>;
  opened: Array<{ user: string; bookIds: Array<number> }>;
  cardKeys: Array<string>;
  bound: Array<{ book: number; reader: number | null }>;
  counters: Record<number, number>;
  copies: Array<{ finish: string; polish: number }>;
}

interface App {
  db: Database;
  close: () => void;
}

const MIGRATIONS_DIR = new URL("../../../drizzle/", import.meta.url);

function migrationStatements(): Array<string> {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .flatMap((f) =>
      unstable_splitSqlQuery(readFileSync(new URL(f, MIGRATIONS_DIR), "utf8")),
    );
}

async function run(db: Database, a: Act): Promise<unknown> {
  switch (a.op) {
    case "claim":
      return grantPack(db, a.user, "daily", a.day);
    case "open": {
      const [p] = await unopenedPacks(db, a.user);
      return p
        ? openPack(db, a.user, p.id, mulberry32(p.id.length), { setSlug: "s" })
        : null;
    }
    case "bind":
      await addCards(
        db,
        a.user,
        [{ bookId: a.book, state: "proof", source: "pack" }],
        { upgrade: false },
      );
      return applyCardAction(db, a.user, a.book, {
        type: "finish",
        rating: null,
      });
  }
}

const store = host<App, Act, unknown, Snap>({
  async open() {
    const { d1, close } = localD1();
    await d1.batch(migrationStatements().map((s) => d1.prepare(s)));
    setWorkerEnv({ DB: d1 });
    const db = dbFromD1(d1) as Database;
    await db.insert(users).values(
      USERS.map((id) => ({
        id,
        name: id,
        email: `${id}@example.test`,
        username: id,
      })),
    );
    // Eight pool books, so a pack (5) can always be filled.
    for (let id = 1; id <= 8; id++) {
      await db.insert(books).values({
        id,
        title: `Book ${id}`,
        genre: "fantasy",
        rating: 4,
        inPool: true,
      });
    }
    await db
      .insert(sets)
      .values({ slug: "s", name: "S", code: "SS", pitch: "test" });
    for (let id = 1; id <= 8; id++)
      await db
        .insert(setBooks)
        .values({ setSlug: "s", bookId: id, number: id });
    return { db, close };
  },
  act: ({ db }, a) => run(db, a),
  round: ({ db }, actions) => Promise.all(actions.map((a) => run(db, a))),
  async observe({ db }) {
    const allPacks = await db.select().from(packs);
    const allCards = await db.select().from(cards);
    const counters = await db.select().from(bookReaders);
    return {
      packKeys: allPacks.map((p) => `${p.userId}|${p.kind}|${p.ref}`),
      opened: allPacks
        .filter((p) => p.openedAt)
        .map((p) => ({ user: p.userId, bookIds: p.bookIds ?? [] })),
      cardKeys: allCards.map((c) => `${c.userId}|${c.bookId}`),
      bound: allCards
        .filter((c) => c.state === "bound")
        .map((c) => ({ book: c.bookId, reader: c.readerNumber })),
      counters: Object.fromEntries(counters.map((c) => [c.bookId, c.count])),
      copies: allCards.map((c) => ({ finish: c.finish, polish: c.polish })),
    };
  },
  close: (app) => app.close(),
});

export default test<Act, Record<string, never>, { store: typeof store }>({
  id: "cards-packs",
  maxSteps: 10,
  concurrency: 2,
  hosts: { store },
  state: () => ({}),
  choices(): Array<Choice<Act>> {
    const out: Array<Choice<Act>> = [];
    for (const user of USERS) {
      for (const day of DAYS)
        out.push(choice<Act>({ op: "claim", user, day }, 2));
      out.push(choice<Act>({ op: "open", user }, 2));
      for (const book of BOOKS)
        out.push(choice<Act>({ op: "bind", user, book }));
    }
    return out;
  },
  act(w, a) {
    w.hosts.store.send(a);
  },
  check(w) {
    const s = w.snapshots.store;
    expect(new Set(s.packKeys).size, "one-pack-per-day").toEqual(
      s.packKeys.length,
    );
    expect(new Set(s.cardKeys).size, "one-card-per-book").toEqual(
      s.cardKeys.length,
    );
    for (const p of s.opened) {
      expect(new Set(p.bookIds).size, "pack-books-distinct").toEqual(
        p.bookIds.length,
      );
      for (const id of p.bookIds) {
        assert(
          s.cardKeys.includes(`${p.user}|${id}`),
          "opened-pack-became-cards",
          `${p.user} book ${id}`,
        );
      }
    }
    for (const c of s.copies) {
      assert(
        (FINISHES as ReadonlyArray<string>).includes(c.finish),
        "finish-valid",
        c.finish,
      );
      assert(
        c.polish >= 0 && c.polish <= 2,
        "polish-in-range",
        String(c.polish),
      );
    }
    const byBook = new Map<number, Array<number | null>>();
    for (const b of s.bound)
      byBook.set(b.book, [...(byBook.get(b.book) ?? []), b.reader]);
    for (const [book, readers] of byBook) {
      const sorted = [...readers].sort((a, b) => (a ?? 0) - (b ?? 0));
      expect(sorted, `reader-numbers-gapless book ${book}`).toEqual(
        Array.from({ length: readers.length }, (_, i) => i + 1),
      );
      expect(s.counters[book], `counter-matches book ${book}`).toEqual(
        readers.length,
      );
    }
  },
});
