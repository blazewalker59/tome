/** Admin catalog server functions; logic (and the admin gate) in ./impl/catalog-admin.ts. */

import { createServerFn } from "@tanstack/react-start";
import { getDb } from "@/db/client";
import {
  finalize,
  probe,
  reseedPage,
  stats,
} from "@/server/impl/catalog-admin";
import { withErrorLogging } from "@/server/_shared";

export const catalogStatsFn = createServerFn({ method: "GET" }).handler(
  withErrorLogging("catalogStatsFn", async () => stats(await getDb())),
);

export const probeHardcoverFn = createServerFn({ method: "POST" }).handler(
  withErrorLogging("probeHardcoverFn", async () => probe()),
);

export const reseedPageFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => {
    const page = Number((raw as { page?: unknown } | undefined)?.page);
    if (!Number.isInteger(page) || page < 0 || page >= 20) {
      throw new Error("page must be 0–19");
    }
    return { page };
  })
  .handler(
    withErrorLogging("reseedPageFn", async ({ data }) =>
      reseedPage(await getDb(), data.page),
    ),
  );

export const finalizeCatalogFn = createServerFn({ method: "POST" }).handler(
  withErrorLogging("finalizeCatalogFn", async () => finalize(await getDb())),
);
