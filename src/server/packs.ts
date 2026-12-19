/** Pack server functions; logic in ./impl/packs.ts. */

import { createServerFn } from "@tanstack/react-start";
import { getDb } from "@/db/client";
import { claimDaily, listPacks, open } from "@/server/impl/packs";
import { withErrorLogging } from "@/server/_shared";

export type { PackSummary } from "@/server/impl/packs";

export const claimDailyPackFn = createServerFn({ method: "POST" }).handler(
  withErrorLogging("claimDailyPackFn", async () => claimDaily(await getDb())),
);

export const listPacksFn = createServerFn({ method: "GET" }).handler(
  withErrorLogging("listPacksFn", async () => listPacks(await getDb())),
);

export const openPackFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => {
    const r = raw as { id?: unknown; set?: unknown } | undefined;
    if (typeof r?.id !== "string" || r.id.length > 64)
      throw new Error("pack id required");
    const set =
      typeof r.set === "string" && /^[a-z-]{2,40}$/.test(r.set) ? r.set : null;
    return { id: r.id, set };
  })
  .handler(
    withErrorLogging("openPackFn", async ({ data }) =>
      open(await getDb(), data.id, data.set),
    ),
  );
