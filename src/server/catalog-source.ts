/**
 * Where Hardcover data comes from.
 *
 * Production: the live Hardcover API, using the `HARDCOVER_API_TOKEN` Worker
 * secret (the only copy of the token; it never leaves the Worker).
 *
 * Local dev without a token: the committed fixtures in `fixtures/`, so the
 * reseed and the import flow are fully exercisable offline. The fallback is
 * gated on Vite's DEV flag, so a production build can never serve fixture
 * data, even if the secret is missing (it errors instead).
 */

import type {
  HardcoverBookRaw,
  HardcoverUserBook,
} from "@/lib/catalog/hardcover-map";
import {
  HardcoverError,
  PAGE_SIZE,
  fetchCatalogPage,
  fetchUserLibraryPage,
  hasHardcoverToken,
} from "@/server/hardcover";

export type SourceKind = "hardcover" | "fixture";

/** Catalog floor for the reseed query. */
export const RESEED_MIN_RATINGS = 50;
/** Pages of 100 per reseed (≈2,000 books). */
export const RESEED_PAGES = 20;

export async function sourceKind(): Promise<SourceKind> {
  if (await hasHardcoverToken()) return "hardcover";
  if (import.meta.env.DEV) return "fixture";
  throw new HardcoverError(
    "HARDCOVER_API_TOKEN is not configured on this Worker",
  );
}

/** Fixtures load lazily so they never ship in a production bundle. */
async function fixtures() {
  // Statically false in production builds, so the bundler drops the imports.
  if (!import.meta.env.DEV) throw new HardcoverError("Fixtures are dev-only");
  const [catalog, library] = await Promise.all([
    import("../../fixtures/hardcover-catalog.json"),
    import("../../fixtures/hardcover-library.json"),
  ]);
  return { catalog: catalog.default, library: library.default };
}

export const FIXTURE_USERNAME = "demo-reader";

export async function catalogPage(
  page: number,
): Promise<Array<HardcoverBookRaw>> {
  if ((await sourceKind()) === "fixture") {
    const books = (await fixtures()).catalog.books as Array<HardcoverBookRaw>;
    return books.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  }
  return fetchCatalogPage({
    minRatings: RESEED_MIN_RATINGS,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });
}

/** Every page of a user's public Read / Reading / Want to Read shelves. */
export async function userLibrary(
  username: string,
  maxBooks: number,
): Promise<Array<HardcoverUserBook>> {
  if ((await sourceKind()) === "fixture") {
    if (username.toLowerCase() !== FIXTURE_USERNAME) {
      throw new HardcoverError(
        `Local dev has no Hardcover token: only the fixture user "${FIXTURE_USERNAME}" can be imported`,
      );
    }
    return (await fixtures()).library.user_books as Array<HardcoverUserBook>;
  }
  const out: Array<HardcoverUserBook> = [];
  for (let offset = 0; offset < maxBooks; offset += PAGE_SIZE) {
    const page = await fetchUserLibraryPage({
      username,
      limit: PAGE_SIZE,
      offset,
    });
    out.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return out;
}
