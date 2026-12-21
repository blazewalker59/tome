/**
 * Hardcover GraphQL client: server-side only, and only ever run inside the
 * Worker, where `HARDCOVER_API_TOKEN` lives as a secret. Local dev has no
 * token and uses `fixtures/` instead (see `src/server/catalog-source.ts`).
 *
 * The API (https://api.hardcover.app/v1/graphql, a Hasura instance) enforces
 * 60 requests/minute, a maximum query depth of 3 and a 30-second timeout.
 * Requests go through one FIFO queue spaced 1.1 s apart (~54/min).
 *
 * Two queries, both returning the same flat book shape
 * (`HardcoverBookRaw`, mapped by `src/lib/catalog/hardcover-map.ts`):
 *   - `CatalogPage`: the most-read well-rated books, paged, for the reseed.
 *   - `UserLibrary`: a user's public shelves by Hardcover username, for the
 *     import. `cached_contributors` / `cached_tags` / `cached_image` are
 *     Hardcover's denormalised JSON columns, which keep the nesting within
 *     the depth limit.
 */

import type {
  HardcoverBookRaw,
  HardcoverUserBook,
} from "@/lib/catalog/hardcover-map";
import { getEnv } from "@/lib/env";

const HARDCOVER_GRAPHQL = "https://api.hardcover.app/v1/graphql";

/** 60 req/min allowed; 1100ms gap gives ~54 req/min with headroom. */
const MIN_REQUEST_SPACING_MS = 1100;

const BOOK_FIELDS = /* GraphQL */ `
  id
  slug
  title
  description
  pages
  release_year
  rating
  ratings_count
  users_read_count
  cached_image
  cached_tags
  cached_contributors
`;

/**
 * Query variants, tried in order until one succeeds; the winner is
 * remembered per isolate. Tome's view of Hardcover's schema can't be
 * verified without the production token, so each query degrades
 * gracefully (a different ordering column, a different scalar type for the
 * username, no per-read dates) instead of failing outright. The admin probe
 * reports which variant is live.
 */
const CATALOG_ORDERS = ["users_read_count", "users_count", "ratings_count"];

function catalogQuery(orderBy: string): string {
  return /* GraphQL */ `
    query CatalogPage($minRatings: Int!, $limit: Int!, $offset: Int!) {
      books(
        where: { ratings_count: { _gte: $minRatings } }
        order_by: { ${orderBy}: desc }
        limit: $limit
        offset: $offset
      ) {
        ${BOOK_FIELDS}
      }
    }
  `;
}

/**
 * Hardcover status ids: 1 Want to Read, 2 Currently Reading, 3 Read,
 * 5 Did Not Finish (skipped).
 */
const LIBRARY_VARIANTS = [
  { usernameType: "citext!", reads: true },
  { usernameType: "String!", reads: true },
  { usernameType: "citext!", reads: false },
  { usernameType: "String!", reads: false },
];

function libraryQuery(v: { usernameType: string; reads: boolean }): string {
  const reads = v.reads
    ? `user_book_reads(order_by: { finished_at: desc_nulls_last }, limit: 1) {
        started_at
        finished_at
      }`
    : "";
  return /* GraphQL */ `
    query UserLibrary($username: ${v.usernameType}, $limit: Int!, $offset: Int!) {
      user_books(
        where: {
          user: { username: { _eq: $username } }
          status_id: { _in: [1, 2, 3] }
        }
        order_by: { id: asc }
        limit: $limit
        offset: $offset
      ) {
        status_id
        rating
        last_read_date
        ${reads}
        book {
          ${BOOK_FIELDS}
        }
      }
    }
  `;
}

let catalogVariant: number | null = null;
let libraryVariant: number | null = null;

/** Which query variants are live (for the admin probe). */
export function liveVariants() {
  return {
    catalogOrder:
      catalogVariant === null ? null : CATALOG_ORDERS[catalogVariant]!,
    library: libraryVariant === null ? null : LIBRARY_VARIANTS[libraryVariant]!,
  };
}

async function firstWorking<T>(
  remembered: number | null,
  count: number,
  attempt: (i: number) => Promise<T>,
  remember: (i: number) => void,
): Promise<T> {
  if (remembered !== null) return attempt(remembered);
  let lastError: unknown;
  for (let i = 0; i < count; i++) {
    try {
      const out = await attempt(i);
      remember(i);
      return out;
    } catch (err) {
      // Only schema mismatches fall through; auth/rate-limit errors are real.
      if (!(err instanceof HardcoverError)) throw err;
      if (err.status !== undefined && err.status !== 400) throw err;
      lastError = err;
    }
  }
  throw lastError;
}

export const PAGE_SIZE = 100;
/** Hardcover usernames are letters, digits, dash, underscore, dot. */
export const HARDCOVER_USERNAME = /^[A-Za-z0-9_.-]{2,40}$/;

export async function hasHardcoverToken(): Promise<boolean> {
  return Boolean(await getEnv("HARDCOVER_API_TOKEN"));
}

export async function fetchCatalogPage(args: {
  minRatings: number;
  limit: number;
  offset: number;
}): Promise<Array<HardcoverBookRaw>> {
  const json = await firstWorking(
    catalogVariant,
    CATALOG_ORDERS.length,
    (i) =>
      hardcoverRequest<{ books?: Array<HardcoverBookRaw> }>(
        "CatalogPage",
        catalogQuery(CATALOG_ORDERS[i]!),
        args,
      ),
    (i) => (catalogVariant = i),
  );
  return json.books ?? [];
}

export async function fetchUserLibraryPage(args: {
  username: string;
  limit: number;
  offset: number;
}): Promise<Array<HardcoverUserBook>> {
  if (!HARDCOVER_USERNAME.test(args.username)) {
    throw new HardcoverError(`Not a Hardcover username: ${args.username}`);
  }
  const json = await firstWorking(
    libraryVariant,
    LIBRARY_VARIANTS.length,
    (i) =>
      hardcoverRequest<{ user_books?: Array<HardcoverUserBook> }>(
        "UserLibrary",
        libraryQuery(LIBRARY_VARIANTS[i]!),
        args,
      ),
    (i) => (libraryVariant = i),
  );
  return json.user_books ?? [];
}

/**
 * Find books for the admin "Sync sets" (gap books not yet in the catalog).
 * Hardcover refuses pattern operators (`_ilike` answers 403), so: exact
 * title first (straight and curly apostrophes), then Hardcover's own search
 * endpoint (title + author) and a fetch of those ids. Most-read first.
 */
/** Below this, a title match is treated as a stub edition, not the work. */
export const MIN_READERS = 50;

export async function fetchBooksByTitle(
  title: string,
  author = "",
): Promise<Array<HardcoverBookRaw>> {
  const titles = [...new Set([title, title.replace(/'/g, "\u2019")])];
  try {
    const exact = await hardcoverRequest<{ books?: Array<HardcoverBookRaw> }>(
      "BooksByTitle",
      /* GraphQL */ `
        query BooksByTitle($titles: [String!]!) {
          books(
            where: { title: { _in: $titles } }
            order_by: { users_read_count: desc }
            limit: 8
          ) {
            ${BOOK_FIELDS}
          }
        }
      `,
      { titles },
    );
    // A strong exact match ends the search; stubs (an unread edition, no
    // cover) fall through so search can find the real work, which often
    // carries a subtitle ("…: A Biography of Cancer").
    const strong = (exact.books ?? []).filter(
      (b) => (b.users_read_count ?? 0) >= MIN_READERS && b.cached_image,
    );
    if (strong.length > 0) return strong;
  } catch (err) {
    if (!(err instanceof HardcoverError) || err.status === 429) throw err;
    // Refused or unsupported: fall back to search below.
  }
  const found = await hardcoverRequest<{
    search?: { ids?: Array<number | string> };
  }>(
    "SearchBooks",
    /* GraphQL */ `
      query SearchBooks($query: String!) {
        search(query: $query, query_type: "Book", per_page: 8, page: 1) {
          ids
        }
      }
    `,
    { query: `${title} ${author}`.trim() },
  );
  const ids = (found.search?.ids ?? [])
    .map((x) => Number(x))
    .filter((x) => Number.isInteger(x) && x > 0);
  if (ids.length === 0) return [];
  const byId = await hardcoverRequest<{ books?: Array<HardcoverBookRaw> }>(
    "BooksByIds",
    /* GraphQL */ `
      query BooksByIds($ids: [Int!]!) {
        books(where: { id: { _in: $ids } }) {
          ${BOOK_FIELDS}
        }
      }
    `,
    { ids },
  );
  return byId.books ?? [];
}

/** A book's series memberships, as Hardcover lists them. */
export interface HardcoverSeriesRow {
  book_id: number;
  position: number | null;
  compilation: boolean | null;
  series: { name: string | null; books_count: number | null } | null;
}

/**
 * Series rows for some books, for the admin "Sync book details". Queried
 * from the top-level `book_series` table so the nesting stays within
 * Hardcover's depth limit (books → book_series → series → name is 4).
 * Two filter spellings (by column, else through the relation); a schema
 * mismatch surfaces as an error the admin page reports, and nothing else
 * (import, reseed) shares this query.
 */
let seriesVariant: number | null = null;

export async function fetchSeriesRows(
  ids: ReadonlyArray<number>,
): Promise<Array<HardcoverSeriesRow>> {
  const filters = [
    "{ book_id: { _in: $ids }, compilation: { _eq: false } }",
    "{ book: { id: { _in: $ids } }, compilation: { _eq: false } }",
  ];
  return firstWorking(
    seriesVariant,
    filters.length,
    async (i) => {
      const data = await hardcoverRequest<{
        book_series?: Array<HardcoverSeriesRow>;
      }>(
        "BookSeries",
        /* GraphQL */ `
          query BookSeries($ids: [Int!]!) {
            book_series(where: ${filters[i]}) {
              book_id
              position
              compilation
              series { name books_count }
            }
          }
        `,
        { ids },
      );
      return data.book_series ?? [];
    },
    (i) => (seriesVariant = i),
  );
}

/** A book's most-read English edition that has a cover. */
export interface HardcoverEditionRow {
  id: number;
  book_id: number;
  title: string | null;
  users_count: number | null;
  cached_image?: { url?: string | null } | string | null;
  image?: { url?: string | null } | null;
}

/**
 * Most-read English edition with a cover, one per book (`distinct_on`, so
 * a book with hundreds of editions can't crowd the others out of a batch).
 * Variants: the language filter through the relation, else by id (1 is
 * English on Hardcover); the cover as `cached_image`, else `image.url`.
 */
let editionVariant: number | null = null;

export async function fetchEnglishEditions(
  ids: ReadonlyArray<number>,
): Promise<Array<HardcoverEditionRow>> {
  const variants = [
    {
      lang: 'language: { language: { _eq: "English" } }',
      cover: "image_id: { _is_null: false }",
      fields: "cached_image",
    },
    {
      lang: "language_id: { _eq: 1 }",
      cover: "image_id: { _is_null: false }",
      fields: "cached_image",
    },
    {
      lang: 'language: { language: { _eq: "English" } }',
      cover: "",
      fields: "image { url }",
    },
  ];
  return firstWorking(
    editionVariant,
    variants.length,
    async (i) => {
      const v = variants[i]!;
      const data = await hardcoverRequest<{
        editions?: Array<HardcoverEditionRow>;
      }>(
        "EnglishEditions",
        /* GraphQL */ `
          query EnglishEditions($ids: [Int!]!) {
            editions(
              where: { book_id: { _in: $ids }, ${v.lang}, ${v.cover} }
              distinct_on: book_id
              order_by: [{ book_id: asc }, { users_count: desc }]
            ) {
              id
              book_id
              title
              users_count
              ${v.fields}
            }
          }
        `,
        { ids },
      );
      return data.editions ?? [];
    },
    (i) => (editionVariant = i),
  );
}

export function editionCover(e: HardcoverEditionRow): string | null {
  const c = e.cached_image ?? e.image ?? null;
  const url = typeof c === "string" ? c : c?.url;
  return url?.trim() || null;
}

/** Language and readership of specific editions (where covers came from). */
export interface EditionInfo {
  language: string | null;
  usersCount: number;
}

export async function fetchEditionInfo(
  ids: ReadonlyArray<number>,
): Promise<Map<number, EditionInfo>> {
  if (ids.length === 0) return new Map();
  const data = await hardcoverRequest<{
    editions?: Array<{
      id: number;
      users_count?: number | null;
      language?: { language?: string | null } | null;
    }>;
  }>(
    "EditionInfo",
    /* GraphQL */ `
      query EditionInfo($ids: [Int!]!) {
        editions(where: { id: { _in: $ids } }) {
          id
          users_count
          language {
            language
          }
        }
      }
    `,
    { ids },
  );
  return new Map(
    (data.editions ?? []).map((e) => [
      e.id,
      {
        language: e.language?.language ?? null,
        usersCount: e.users_count ?? 0,
      },
    ]),
  );
}

/** Descriptions for books that have none stored yet. */
export async function fetchDescriptions(
  ids: ReadonlyArray<number>,
): Promise<Array<{ id: number; description: string | null }>> {
  if (ids.length === 0) return [];
  const data = await hardcoverRequest<{
    books?: Array<{ id: number; description: string | null }>;
  }>(
    "BookDescriptions",
    /* GraphQL */ `
      query BookDescriptions($ids: [Int!]!) {
        books(where: { id: { _in: $ids } }) {
          id
          description
        }
      }
    `,
    { ids },
  );
  return data.books ?? [];
}

/**
 * FIFO queue of pending requests. Each enqueued function returns a
 * promise; we chain them so the next only runs `MIN_REQUEST_SPACING_MS`
 * after the previous *started*. Module-level state — intentional. The
 * queue is per-process, which on Cloudflare Workers means per-isolate.
 * An admin clicking the ingest button a few times per minute won't ever
 * produce cross-isolate concurrency worth worrying about.
 */
let lastRequestStartedAt = 0;

async function withRateLimit<T>(fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const waitFor = lastRequestStartedAt + MIN_REQUEST_SPACING_MS - now;
  if (waitFor > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitFor));
  }
  lastRequestStartedAt = Date.now();
  return fn();
}

/**
 * Reset the rate-limit clock. Exported for tests — our test harness
 * runs many requests back-to-back and we don't want each test to wait
 * 1.1 seconds. NEVER call this from application code.
 */
export function __resetRateLimitForTests(): void {
  lastRequestStartedAt = 0;
  catalogVariant = null;
  libraryVariant = null;
}

export class HardcoverError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "HardcoverError";
  }
}

/**
 * Internal: perform a rate-limited GraphQL request. Throws
 * `HardcoverError` on transport / auth / rate-limit / GraphQL failures;
 * returns the `data` payload on success. Operations return their own
 * slice of `data` (caller narrows).
 */
async function hardcoverRequest<T>(
  operationName: string,
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const token = await getEnv("HARDCOVER_API_TOKEN");
  if (!token) {
    throw new HardcoverError(
      "Missing HARDCOVER_API_TOKEN. On Cloudflare Workers set it with " +
        "`wrangler secret put HARDCOVER_API_TOKEN --name tome`. Locally " +
        "put it in .env.local.",
    );
  }

  return withRateLimit(async () => {
    const res = await fetch(HARDCOVER_GRAPHQL, {
      method: "POST",
      headers: {
        // Hardcover accepts raw tokens OR `Bearer <token>` — we use the
        // canonical Bearer prefix. Some tokens in their docs show no
        // prefix; if adoption breaks, revisit.
        authorization: token.startsWith("Bearer ") ? token : `Bearer ${token}`,
        "content-type": "application/json",
        // API docs request identifiable UAs; keep it short and grep-able.
        "user-agent": "tome (+https://tome.blaze.red)",
      },
      body: JSON.stringify({ operationName, query, variables }),
    });

    if (res.status === 429) {
      throw new HardcoverError("Hardcover rate limit hit (429)", 429);
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new HardcoverError(
        `Hardcover API returned ${res.status}`,
        res.status,
        body,
      );
    }

    const json = (await res.json()) as {
      data?: T;
      errors?: Array<{ message: string }>;
    };

    if (json.errors && json.errors.length > 0) {
      throw new HardcoverError(
        `Hardcover GraphQL error: ${json.errors.map((e) => e.message).join("; ")}`,
        undefined,
        json.errors,
      );
    }
    if (!json.data) {
      throw new HardcoverError(
        `Hardcover response missing data for ${operationName}`,
      );
    }
    return json.data;
  });
}
