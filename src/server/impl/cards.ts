/**
 * Binder + card server functions.
 */

import { and, desc, eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { CardAction } from "@/lib/cards/store";
import type { CardData } from "@/lib/cards/types";
import { applyCardAction } from "@/lib/cards/store";
import { books, cards, users } from "@/db/schema";
import {
  getSessionUser,
  httpError,
  requireSessionUser,
} from "@/lib/auth/session";
import { toCardData } from "@/lib/cards/book-to-card";
import { setInfoFor } from "@/lib/sets/store";

export interface Binder {
  /** Has this reader imported from Hardcover yet? (Drives the import card.) */
  imported: boolean;
  bound: Array<CardData>;
  reading: Array<CardData>;
  proofs: Array<CardData>;
}

export async function getBinder(db: Database): Promise<Binder> {
  const user = await requireSessionUser();
  const rows = await db
    .select({ card: cards, book: books })
    .from(cards)
    .innerJoin(books, eq(books.id, cards.bookId))
    .where(eq(cards.userId, user.id))
    .orderBy(desc(cards.boundAt), desc(cards.acquiredAt));
  const [me] = await db
    .select({ at: users.importedAt })
    .from(users)
    .where(eq(users.id, user.id));
  const out: Binder = {
    imported: Boolean(me?.at),
    bound: [],
    reading: [],
    proofs: [],
  };
  const placed = await setInfoFor(
    db,
    rows.map((r) => r.book.id),
  );
  for (const { card, book } of rows) {
    const data = toCardData(book, card, placed.get(book.id));
    if (card.state === "bound") out.bound.push(data);
    else if (card.state === "reading") out.reading.push(data);
    else out.proofs.push(data);
  }
  return out;
}

export interface CardView {
  card: CardData;
  owned: boolean;
  signedIn: boolean;
  ratingsCount: number;
  readersCount: number;
  rating: number | null;
}

export async function getCard(db: Database, bookId: number): Promise<CardView> {
  const [book] = await db.select().from(books).where(eq(books.id, bookId));
  if (!book) throw httpError(404, "No such book");
  const user = await getSessionUser();
  const [mine] = user
    ? await db
        .select()
        .from(cards)
        .where(and(eq(cards.userId, user.id), eq(cards.bookId, bookId)))
    : [];
  return {
    card: toCardData(
      book,
      mine,
      (await setInfoFor(db, [book.id])).get(book.id),
    ),
    owned: Boolean(mine),
    signedIn: Boolean(user),
    ratingsCount: book.ratingsCount,
    readersCount: book.readersCount,
    rating: book.rating,
  };
}

export async function cardAction(
  db: Database,
  bookId: number,
  action: CardAction,
): Promise<CardView> {
  const user = await requireSessionUser();
  await applyCardAction(db, user.id, bookId, action);
  return getCard(db, bookId);
}
