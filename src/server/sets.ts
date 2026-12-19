/** Set server functions; logic in ./impl/sets.ts. */

import { createServerFn } from "@tanstack/react-start";
import { getDb } from "@/db/client";
import { getSet, listSets, syncSetsAdmin } from "@/server/impl/sets";
import { withErrorLogging } from "@/server/_shared";

export type { SetDetail, SetSummary } from "@/server/impl/sets";

export const listSetsFn = createServerFn({ method: "GET" }).handler(
  withErrorLogging("listSetsFn", async () => listSets(await getDb())),
);

export const getSetFn = createServerFn({ method: "GET" })
  .validator((raw: unknown) => {
    const slug = (raw as { slug?: unknown } | undefined)?.slug;
    if (typeof slug !== "string" || !/^[a-z-]{2,40}$/.test(slug))
      throw new Error("set slug required");
    return { slug };
  })
  .handler(
    withErrorLogging("getSetFn", async ({ data }) =>
      getSet(await getDb(), data.slug),
    ),
  );

export const syncSetsFn = createServerFn({ method: "POST" }).handler(
  withErrorLogging("syncSetsFn", async () => syncSetsAdmin(await getDb())),
);
