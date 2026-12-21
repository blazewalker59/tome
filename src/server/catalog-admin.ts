/** Admin catalog server functions; logic (and the admin gate) in ./impl/catalog-admin.ts. */

import { createServerFn } from "@tanstack/react-start";
import { getDb } from "@/db/client";
import {
  finalize,
  probe,
  qualityReport,
  reseedPage,
  stats,
  syncBookDetails,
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

export const syncBookDetailsFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => {
    const r = raw as { offset?: unknown; dryRun?: unknown } | undefined;
    const offset = Number(r?.offset);
    if (!Number.isInteger(offset) || offset < 0 || offset > 100_000) {
      throw new Error("offset must be a non-negative integer");
    }
    return { offset, dryRun: r?.dryRun === true };
  })
  .handler(
    withErrorLogging("syncBookDetailsFn", async ({ data }) =>
      syncBookDetails(await getDb(), data.offset, data.dryRun),
    ),
  );

export const qualityReportFn = createServerFn({ method: "POST" }).handler(
  withErrorLogging("qualityReportFn", async () => qualityReport(await getDb())),
);
