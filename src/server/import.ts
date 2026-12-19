/** Hardcover import server functions; logic in ./impl/import.ts. */

import { createServerFn } from "@tanstack/react-start";
import { getDb } from "@/db/client";
import { importLibrary, onboardingState } from "@/server/impl/import";
import { withErrorLogging } from "@/server/_shared";

export type { ImportResult, OnboardingState } from "@/server/impl/import";

export const importLibraryFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => {
    const u = (raw as { username?: unknown } | undefined)?.username;
    if (typeof u !== "string" || u.length > 60)
      throw new Error("username required");
    return { username: u };
  })
  .handler(
    withErrorLogging("importLibraryFn", async ({ data }) =>
      importLibrary(await getDb(), data.username),
    ),
  );

export const onboardingStateFn = createServerFn({ method: "GET" }).handler(
  withErrorLogging("onboardingStateFn", async () =>
    onboardingState(await getDb()),
  ),
);
