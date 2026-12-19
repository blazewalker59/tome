/** Binder + card server functions; logic in ./impl/cards.ts. */

import { createServerFn } from "@tanstack/react-start";
import type { CardAction } from "@/lib/cards/store";
import { getDb } from "@/db/client";
import { cardAction, getBinder, getCard } from "@/server/impl/cards";
import { withErrorLogging } from "@/server/_shared";

export type { Binder, CardView } from "@/server/impl/cards";

function parseAction(raw: unknown): CardAction {
  const a = raw as { type?: unknown; rating?: unknown };
  const rating = typeof a.rating === "number" ? a.rating : null;
  switch (a.type) {
    case "start":
    case "setAside":
      return { type: a.type };
    case "finish":
    case "readBefore":
    case "rate":
      return { type: a.type, rating };
    default:
      throw new Error("Unknown card action");
  }
}

export const getBinderFn = createServerFn({ method: "GET" }).handler(
  withErrorLogging("getBinderFn", async () => getBinder(await getDb())),
);

export const getCardFn = createServerFn({ method: "GET" })
  .validator((raw: unknown) => {
    const id = Number((raw as { id?: unknown } | undefined)?.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("book id required");
    return { id };
  })
  .handler(
    withErrorLogging("getCardFn", async ({ data }) =>
      getCard(await getDb(), data.id),
    ),
  );

export const cardActionFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => {
    const r = (raw ?? {}) as { id?: unknown; action?: unknown };
    const id = Number(r.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("book id required");
    return { id, action: parseAction(r.action) };
  })
  .handler(
    withErrorLogging("cardActionFn", async ({ data }) => {
      return cardAction(await getDb(), data.id, data.action);
    }),
  );
