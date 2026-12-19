/** Admin demo-mode server functions; logic (and the admin gate) in ./impl/demo.ts. */

import { createServerFn } from "@tanstack/react-start";
import type { ResetScope } from "@/server/demo-scopes";
import { getDb } from "@/db/client";
import { RESET_SCOPES } from "@/server/demo-scopes";
import { grant, reset, state } from "@/server/impl/demo";
import { withErrorLogging } from "@/server/_shared";

export type { ResetScope };

export const demoStateFn = createServerFn({ method: "GET" }).handler(
  withErrorLogging("demoStateFn", async () => state(await getDb())),
);

export const demoResetFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => {
    const scope = (raw as { scope?: unknown } | undefined)?.scope;
    if (!RESET_SCOPES.includes(scope as ResetScope))
      throw new Error("bad scope");
    return { scope: scope as ResetScope };
  })
  .handler(
    withErrorLogging("demoResetFn", async ({ data }) =>
      reset(await getDb(), data.scope),
    ),
  );

export const demoGrantPackFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => {
    const kind = (raw as { kind?: unknown } | undefined)?.kind;
    if (kind !== "daily" && kind !== "puzzle")
      throw new Error("kind is daily | puzzle");
    return { kind: kind as "daily" | "puzzle" };
  })
  .handler(
    withErrorLogging("demoGrantPackFn", async ({ data }) =>
      grant(await getDb(), data.kind),
    ),
  );
