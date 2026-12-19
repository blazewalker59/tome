/** Home screen server function; logic in ./impl/home.ts. */

import { createServerFn } from "@tanstack/react-start";
import { getDb } from "@/db/client";
import { getHome } from "@/server/impl/home";
import { withErrorLogging } from "@/server/_shared";

export type { HomeView } from "@/server/impl/home";

export const getHomeFn = createServerFn({ method: "GET" }).handler(
  withErrorLogging("getHomeFn", async () => getHome(await getDb())),
);
