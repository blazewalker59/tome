/**
 * Server functions for the editorial pack + user collection.
 *
 * These run on the server only (TanStack Start strips the `"use server"`
 * body from client bundles). They are the single write path into the
 * `collection_cards` table, so business rules (dupe → shards, first-pack
 * attribution) live here rather than scattered across the UI.
 *
 * Authentication: `getSessionUser()` reads the Better Auth session from
 * request cookies. Every function that writes requires a user; reads
 * return `null` for anonymous callers so the UI can render a sign-in CTA.
 */

import { createServerFn } from "@tanstack/react-start";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";

import { withErrorLogging } from "./_shared";
import { loadPreviewCovers } from "./pack-previews";
import type { BookRow } from "@/lib/cards/book-to-card";
import type { BatchItem } from "drizzle-orm/batch";
import { getDb } from "@/db/client";
import {
  books,
  collectionCards,
  packBooks,
  packRips,
  packs,
  shardBalances,
  shardEvents,
  users,
} from "@/db/schema";
import { getSessionUser } from "@/lib/auth/session";
import { getEconomy } from "@/lib/economy/config";
import {
  grantShards,
  rebuildBalanceStatement,
  spendShards,
} from "@/lib/economy/ledger";
import { classifyRip } from "@/lib/cards/classify-rip";

/**
 * A statement that can go into `db.batch([...])`. Drizzle types each builder
 * differently (insert vs update vs raw), so a heterogeneous array needs the
 * common `BatchItem` supertype to be assembled conditionally the way
 * `recordRipFn` does.
 */
type BatchStatement = BatchItem<"sqlite">;

/**
 * Wrapper removed — moved to `./_shared` so both `collection.ts` and
 * `user-packs.ts` (and any future server module) share one definition.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Shared types
// ─────────────────────────────────────────────────────────────────────────────

export interface PackPayload {
  packId: string;
  slug: string;
  name: string;
  description: string | null;
  /** Optional bespoke cover art. When set, the rip seal renders this
   *  as the seal face instead of the genre gradient. */
  coverImageUrl: string | null;
  /** Editorial genre tags (kebab-case, max 3). The first entry drives
   *  the rip wrapper gradient — see `packGradient` in
   *  src/lib/packs/gradient.ts. Empty array for legacy packs that
   *  haven't been tagged yet; the gradient helper falls back to the
   *  slug map and then the default. */
  genreTags: ReadonlyArray<string>;
  books: ReadonlyArray<BookRow>;
}

/**
 * Lightweight summary row for the pack-picker carousel on /rip.
 * Omits the book list — the carousel only needs identity + art + a
 * book count so it can render a cover thumbnail. The full book list is
 * fetched lazily when the user drills into /rip/$slug.
 */
export interface PackSummary {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  coverImageUrl: string | null;
  /** Editorial genre tags (kebab-case, max 3). First entry drives the
   *  pack-tile gradient on /rip and the home grid. */
  genreTags: ReadonlyArray<string>;
  bookCount: number;
  /** Up to three covers (by pack position) for the booster wrapper art. */
  previewCovers: ReadonlyArray<string>;
}

export interface AcquisitionEntry {
  bookId: string;
  /** ID of the pack this book was first acquired from, or null if
   *  attribution is missing (legacy rows, manual imports). Stable key
   *  suitable for grouping in the UI. */
  packId: string | null;
  /** URL-safe pack identifier; same nullability as `packId`. */
  packSlug: string | null;
  /** Human label — e.g. "Modern Fantasy Starter" — falls back to
   *  "Editorial pack" when attribution is missing so the UI never has
   *  to render an empty string. */
  packName: string;
  acquiredAt: number; // epoch ms
}

export interface RecentPullEntry {
  bookId: string;
  title: string;
  /** Nullable because `books.cover_url` is nullable (not every imported
   *  book has art yet). UI renders a rarity-tinted placeholder when
   *  missing rather than a broken `<img>`. */
  coverUrl: string | null;
  rarity: string;
  acquiredAt: number;
}

export interface CollectionPayload {
  ownedBookIds: ReadonlyArray<string>;
  /** Full catalog rows for every owned book. The collection page needs
   *  `BookRow` data (title, authors, cover, rarity, mood tags) to render
   *  its grid; inlining the join here lets the page drop a second
   *  round-trip to a pack-contents fetcher. Kept ordered by
   *  first-acquired desc so the page's default "newest first" sort
   *  falls out naturally. */
  ownedBooks: ReadonlyArray<BookRow>;
  acquisitions: ReadonlyArray<AcquisitionEntry>;
  shardBalance: number;
  /** Newest-first snapshot of the last 5 unique books the user pulled.
   *  Enough metadata (title + cover + rarity) so the Home "recent rips"
   *  row can render without an extra query. Kept short — the Home card
   *  just needs a glance, and more rows would crowd the viewport. */
  recentPulls: ReadonlyArray<RecentPullEntry>;
}

export interface RecordRipInput {
  packId: string;
  pulledBookIds: ReadonlyArray<string>;
}

export interface RecordRipResult {
  /** Book IDs the user didn't already own (first-time acquisitions). */
  newBookIds: ReadonlyArray<string>;
  /** Book IDs already in the collection — converted to shards. */
  duplicateBookIds: ReadonlyArray<string>;
  /**
   * Total shards credited by this rip — sum of dupe refunds only.
   * Does NOT include the pack cost debit (which reduces balance).
   * UI can compute net change as `shardsAwarded - packCost` if it
   * wants to show "-25 net" on a bad rip.
   */
  shardsAwarded: number;
  /** Shards deducted for the rip itself. */
  packCost: number;
  /** User's balance after the entire rip (debit + refunds). */
  newShardBalance: number;
}

/**
 * Thrown by `recordRipFn` when the user can't afford the pack cost.
 * The client checks `err.message.startsWith('INSUFFICIENT_SHARDS:')`
 * to render a "need N more shards" state instead of a generic error.
 * Kept as a string-prefix convention rather than a discriminated
 * union result so existing callers don't have to change their
 * throw/catch shape.
 */
export const INSUFFICIENT_SHARDS_PREFIX = "INSUFFICIENT_SHARDS:";

/**
 * Thrown by `recordRipFn` when the caller tries to rip a pack they
 * authored. Surfaces as a distinct error so the UI can render a
 * friendly "you can't rip your own pack" state rather than a generic
 * failure. Self-rips would otherwise let creators farm dupe refunds
 * on the books they curated into the pack.
 */
export const SELF_RIP_PREFIX = "SELF_RIP:";

/**
 * Thrown by `recordRipFn` when the client posts pulled book IDs that
 * are not all members of the named pack. Indicates either a stale
 * pack payload (rare) or a tampered request (the normal case). The
 * server is the authority on what books a pack contains; the client-
 * side roll is just an animation seed.
 */
export const INVALID_PULL_PREFIX = "INVALID_PULL:";

// Shard payout is derived from the economy config (CORE_LOOP_PLAN §1).
// Flat per-dupe in v1; the config shape allows per-rarity overrides
// later without touching this file.

// ─────────────────────────────────────────────────────────────────────────────
// Read: editorial pack
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Internal: load a pack + its books by slug. Used by both the
 * default-pack fetcher (home/landing animation) and the slug-param
 * fetcher (/rip/$slug) — both of which only ever serve editorial
 * (Tome-authored) packs. User-built packs live under `/u/$username/$slug`
 * and use `loadUserPack` below so their slug is resolved within the
 * creator's namespace.
 */
async function loadPackBySlug(slug: string): Promise<PackPayload> {
  const database = await getDb();

  const [pack] = await database
    .select({
      id: packs.id,
      slug: packs.slug,
      name: packs.name,
      description: packs.description,
      coverImageUrl: packs.coverImageUrl,
      genreTags: packs.genreTags,
    })
    .from(packs)
    // Editorial namespace only: creator_id IS NULL.
    .where(and(eq(packs.slug, slug), isNull(packs.creatorId)))
    .limit(1);

  if (!pack) {
    throw new Error(`[server/collection] pack "${slug}" not found.`);
  }

  const rows = await database
    .select({
      id: books.id,
      title: books.title,
      authors: books.authors,
      coverUrl: books.coverUrl,
      description: books.description,
      pageCount: books.pageCount,
      publishedYear: books.publishedYear,
      genre: books.genre,
      rarity: books.rarity,
      moodTags: books.moodTags,
    })
    .from(packBooks)
    .innerJoin(books, eq(packBooks.bookId, books.id))
    .where(eq(packBooks.packId, pack.id));

  return {
    packId: pack.id,
    slug: pack.slug,
    name: pack.name,
    description: pack.description,
    coverImageUrl: pack.coverImageUrl,
    genreTags: pack.genreTags ?? [],
    books: rows,
  };
}

/**
 * Internal: load a published user pack by (username, slug). Mirrors
 * `loadPackBySlug` but resolves through the user namespace so both
 * rip flows (editorial vs creator-authored) return the same
 * `PackPayload` shape and can share the `/rip/…` component tree.
 * Drafts (`is_public = false`) are rejected — only published packs
 * are rippable.
 */
async function loadUserPack(
  username: string,
  slug: string,
): Promise<PackPayload> {
  const database = await getDb();

  const [pack] = await database
    .select({
      id: packs.id,
      slug: packs.slug,
      name: packs.name,
      description: packs.description,
      coverImageUrl: packs.coverImageUrl,
      genreTags: packs.genreTags,
    })
    .from(packs)
    .innerJoin(users, eq(packs.creatorId, users.id))
    .where(
      and(
        eq(users.username, username),
        eq(packs.slug, slug),
        eq(packs.isPublic, true),
      ),
    )
    .limit(1);

  if (!pack) {
    throw new Error(
      `[server/collection] user pack @${username}/${slug} not found.`,
    );
  }

  const rows = await database
    .select({
      id: books.id,
      title: books.title,
      authors: books.authors,
      coverUrl: books.coverUrl,
      description: books.description,
      pageCount: books.pageCount,
      publishedYear: books.publishedYear,
      genre: books.genre,
      rarity: books.rarity,
      moodTags: books.moodTags,
    })
    .from(packBooks)
    .innerJoin(books, eq(packBooks.bookId, books.id))
    .where(eq(packBooks.packId, pack.id))
    .orderBy(desc(packBooks.packId)); // stable order — actual position sort
  // handled in the rip roller via its own pool weighting

  return {
    packId: pack.id,
    slug: pack.slug,
    name: pack.name,
    description: pack.description,
    coverImageUrl: pack.coverImageUrl,
    genreTags: pack.genreTags ?? [],
    books: rows,
  };
}

/**
 * Fetch a specific pack by slug — used by `/rip/$slug` when the user
 * picks a pack from the carousel. Public so anonymous users can
 * preview; auth is enforced only when they actually commit a rip.
 */
export const getPackBySlugFn = createServerFn({ method: "GET" })
  .inputValidator((raw: unknown) => {
    if (typeof raw !== "object" || raw === null) {
      throw new Error("getPackBySlugFn: expected { slug: string }");
    }
    const { slug } = raw as { slug?: unknown };
    if (typeof slug !== "string" || slug.length === 0) {
      throw new Error("getPackBySlugFn: slug must be a non-empty string");
    }
    return { slug };
  })
  .handler(
    withErrorLogging(
      "getPackBySlugFn",
      async ({ data }): Promise<PackPayload> => {
        return loadPackBySlug(data.slug);
      },
    ),
  );

/**
 * Shape returned by `getPackBooksByIdsFn`. A flat map keyed by pack
 * ID so the collection page can cheaply look up any pack group's
 * manifest without scanning. Packs not found (deleted, private) are
 * simply omitted — callers treat the lookup as advisory and fall
 * back to owned-only listings. The `books` array is the same
 * `BookRow` shape the /rip flow uses so the `PackContentsSheet`
 * component works uniformly across both surfaces.
 */
export interface PackManifestEntry {
  name: string;
  books: ReadonlyArray<BookRow>;
}

export type PackManifestMap = ReadonlyMap<string, PackManifestEntry>;

/**
 * Manifests (full book lists) for a set of packs, keyed by pack id, books in
 * pack-position order. Exported for the D1 integration suite, which runs the
 * real query rather than a copy of it.
 */
export async function loadPackManifests(
  database: Awaited<ReturnType<typeof getDb>>,
  packIds: ReadonlyArray<string>,
): Promise<Record<string, PackManifestEntry>> {
  if (packIds.length === 0) return {};
  // One query that pulls every (pack, book) pair. Filtering by
  // `isPublic = true OR creator_id IS NULL` permits editorial
  // packs (no creator) alongside published user packs while
  // excluding unpublished drafts.
  const rows = await database
    .select({
      packId: packBooks.packId,
      packName: packs.name,
      id: books.id,
      title: books.title,
      authors: books.authors,
      coverUrl: books.coverUrl,
      description: books.description,
      pageCount: books.pageCount,
      publishedYear: books.publishedYear,
      genre: books.genre,
      rarity: books.rarity,
      moodTags: books.moodTags,
    })
    .from(packBooks)
    .innerJoin(books, eq(packBooks.bookId, books.id))
    .innerJoin(packs, eq(packBooks.packId, packs.id))
    .where(
      and(
        inArray(packBooks.packId, [...packIds]),
        // Editorial (null creator) or explicitly published. Built
        // with `or()` so it is parenthesised: the raw
        // `sql\`a is null or b = true\`` this replaces was spliced
        // into the AND unwrapped, which parsed as
        // `(id in … and a is null) or b = true` and returned the
        // books of every public pack, not just the requested ones.
        or(isNull(packs.creatorId), eq(packs.isPublic, true)),
      ),
    )
    .orderBy(asc(packBooks.packId), asc(packBooks.position));

  // Bucket by packId. We keep the pack's name alongside the
  // books so the sheet can render its header without a separate
  // lookup.
  const out: Record<string, PackManifestEntry> = {};
  for (const r of rows) {
    let entry = out[r.packId];
    if (!entry) {
      entry = { name: r.packName, books: [] };
      out[r.packId] = entry;
    }
    (entry.books as Array<BookRow>).push({
      id: r.id,
      title: r.title,
      authors: r.authors,
      coverUrl: r.coverUrl,
      description: r.description,
      pageCount: r.pageCount,
      publishedYear: r.publishedYear,
      genre: r.genre,
      rarity: r.rarity,
      moodTags: r.moodTags,
    });
  }
  return out;
}

/**
 * Batch-fetch the book manifests for a set of packs. Used by
 * `/collection` so the per-pack "in this pack" bottom sheet can
 * render the full contents (not just what the user owns) identically
 * to /rip. Taking a batch of IDs instead of one-at-a-time means the
 * page adds a single round-trip regardless of how many packs the user
 * has rolled from.
 *
 * Public — pack contents aren't secret; `is_public = false` draft
 * packs are intentionally excluded so unlisted drafts don't leak.
 * Editorial packs (creator_id IS NULL) are always visible.
 *
 * Returns a plain object (not a Map) because server-fn serialization
 * doesn't round-trip Map values cleanly; the client rehydrates into
 * a Map on arrival.
 */
export const getPackBooksByIdsFn = createServerFn({ method: "GET" })
  .inputValidator((raw: unknown) => {
    if (typeof raw !== "object" || raw === null) {
      throw new Error("getPackBooksByIdsFn: expected { packIds: string[] }");
    }
    const { packIds } = raw as { packIds?: unknown };
    if (
      !Array.isArray(packIds) ||
      !packIds.every((id) => typeof id === "string")
    ) {
      throw new Error("getPackBooksByIdsFn: packIds must be string[]");
    }
    // Dedup up-front so we don't send redundant IDs to the DB and
    // also so the map we return has a predictable size regardless of
    // caller hygiene.
    return { packIds: Array.from(new Set(packIds as Array<string>)) };
  })
  .handler(
    withErrorLogging(
      "getPackBooksByIdsFn",
      async ({ data }): Promise<Record<string, PackManifestEntry>> => {
        const { packIds } = data;
        // Short-circuit on empty input — otherwise `inArray(col, [])`
        // generates `col IN ()` on some drivers which is a syntax
        // error. Also saves a round-trip.
        if (packIds.length === 0) return {};

        return loadPackManifests(await getDb(), packIds);
      },
    ),
  );

/**
 * Fetch a published user pack by (username, slug). Used by the
 * `/rip/u/$username/$slug` route so creator-authored packs get the
 * same tear-open experience as editorial ones. Returns a `PackPayload`
 * identical in shape to `getPackBySlugFn`'s — callers downstream
 * (`rollRip`, `applyRip`) don't care whether a pack is editorial or
 * user-made.
 */
export const getUserPackFn = createServerFn({ method: "GET" })
  .inputValidator((raw: unknown) => {
    if (typeof raw !== "object" || raw === null) {
      throw new Error("getUserPackFn: expected { username, slug }");
    }
    const { username, slug } = raw as { username?: unknown; slug?: unknown };
    if (typeof username !== "string" || username.length === 0) {
      throw new Error("getUserPackFn: username must be a non-empty string");
    }
    if (typeof slug !== "string" || slug.length === 0) {
      throw new Error("getUserPackFn: slug must be a non-empty string");
    }
    return { username, slug };
  })
  .handler(
    withErrorLogging(
      "getUserPackFn",
      async ({ data }): Promise<PackPayload> => {
        return loadUserPack(data.username, data.slug);
      },
    ),
  );

/**
 * List every editorial pack in the catalog, newest first, with a book
 * count. Drives the /rip picker carousel. Kept separate from
 * `getPackBySlugFn` so the carousel doesn't pay the cost of pulling
 * every book in every pack just to show cover thumbnails. Public.
 */
export const getRipPacksFn = createServerFn({ method: "GET" }).handler(
  withErrorLogging(
    "getRipPacksFn",
    async (): Promise<ReadonlyArray<PackSummary>> => {
      const database = await getDb();
      const rows = await database
        .select({
          id: packs.id,
          slug: packs.slug,
          name: packs.name,
          description: packs.description,
          coverImageUrl: packs.coverImageUrl,
          genreTags: packs.genreTags,
          // Per-pack book count via a correlated aggregate. Avoids a
          // separate N+1 pass and keeps the payload compact for the
          // carousel.
          bookCount: sql<number>`(
          SELECT COUNT(*)
          FROM ${packBooks}
          WHERE ${packBooks.packId} = ${packs.id}
        )`,
        })
        .from(packs)
        // Editorial packs are defined by a NULL creator_id. They share the
        // global "Tome-authored" namespace; user-built packs have creator_id
        // set and surface on user profiles instead.
        .where(and(isNull(packs.creatorId), eq(packs.isPublic, true)))
        .orderBy(desc(packs.createdAt));

      const covers = await loadPreviewCovers(
        database,
        rows.map((r) => r.id),
      );
      return rows.map((r) => ({
        ...r,
        genreTags: r.genreTags ?? [],
        previewCovers: covers[r.id] ?? [],
      }));
    },
  ),
);

// ─────────────────────────────────────────────────────────────────────────────
// Read: user collection
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Lightweight shard-balance read. Lives separately from
 * `getCollectionFn` so chrome like the header dropdown can fetch just
 * the number without pulling every owned book. Returns `null` for
 * anonymous callers so the caller can decide whether to render a
 * placeholder or skip rendering entirely.
 */
export const getShardBalanceFn = createServerFn({ method: "GET" }).handler(
  withErrorLogging(
    "getShardBalanceFn",
    async (): Promise<{ shards: number } | null> => {
      const user = await getSessionUser();
      if (!user) return null;

      const database = await getDb();
      const [row] = await database
        .select({ shards: shardBalances.shards })
        .from(shardBalances)
        .where(eq(shardBalances.userId, user.id))
        .limit(1);

      return { shards: row?.shards ?? 0 };
    },
  ),
);

/**
 * Return the signed-in user's collection. Returns `null` for anonymous
 * callers so the UI can render a sign-in prompt instead of an empty state.
 */
export const getCollectionFn = createServerFn({ method: "GET" }).handler(
  withErrorLogging(
    "getCollectionFn",
    async (): Promise<CollectionPayload | null> => {
      const user = await getSessionUser();
      if (!user) return null;

      const database = await getDb();

      // Pull collection rows + the pack-name snapshot used for "Found in pack: …".
      // LEFT JOIN because `first_acquired_from_pack_id` is nullable (rows
      // inserted manually, future imports, etc).
      const rows = await database
        .select({
          bookId: collectionCards.bookId,
          firstAcquiredAt: collectionCards.firstAcquiredAt,
          packId: packs.id,
          packSlug: packs.slug,
          packName: packs.name,
        })
        .from(collectionCards)
        .leftJoin(packs, eq(collectionCards.firstAcquiredFromPackId, packs.id))
        .where(eq(collectionCards.userId, user.id));

      const [balance] = await database
        .select({ shards: shardBalances.shards })
        .from(shardBalances)
        .where(eq(shardBalances.userId, user.id))
        .limit(1);

      // Full book metadata for every owned book. The collection page
      // renders a grid of cards and needs `BookRow`-shaped data (title,
      // authors, cover, rarity, mood tags) for every entry; joining here
      // lets the page avoid a second round-trip through a pack manifest
      // fetcher. Ordered newest-first so the page's default sort (most
      // recent acquisitions first) falls out without further work.
      const ownedBookRows = await database
        .select({
          id: books.id,
          title: books.title,
          authors: books.authors,
          coverUrl: books.coverUrl,
          description: books.description,
          pageCount: books.pageCount,
          publishedYear: books.publishedYear,
          genre: books.genre,
          rarity: books.rarity,
          moodTags: books.moodTags,
        })
        .from(collectionCards)
        .innerJoin(books, eq(collectionCards.bookId, books.id))
        .where(eq(collectionCards.userId, user.id))
        .orderBy(sql`${collectionCards.firstAcquiredAt} desc`);

      // Recent pulls: 5 newest unique books by first-acquisition time.
      // Separate query (rather than shaping from `rows`) so we can INNER
      // JOIN `books` for the card preview metadata and cap server-side
      // via LIMIT — pulling every row to slice in JS wouldn't scale once
      // collections grow past a few hundred books.
      const recentRows = await database
        .select({
          bookId: collectionCards.bookId,
          firstAcquiredAt: collectionCards.firstAcquiredAt,
          title: books.title,
          coverUrl: books.coverUrl,
          rarity: books.rarity,
        })
        .from(collectionCards)
        .innerJoin(books, eq(collectionCards.bookId, books.id))
        .where(eq(collectionCards.userId, user.id))
        .orderBy(sql`${collectionCards.firstAcquiredAt} desc`)
        .limit(5);

      return {
        ownedBookIds: rows.map((r) => r.bookId),
        ownedBooks: ownedBookRows,
        acquisitions: rows.map((r) => ({
          bookId: r.bookId,
          packId: r.packId ?? null,
          packSlug: r.packSlug ?? null,
          packName: r.packName ?? "Editorial pack",
          acquiredAt: r.firstAcquiredAt.getTime(),
        })),
        shardBalance: balance?.shards ?? 0,
        recentPulls: recentRows.map((r) => ({
          bookId: r.bookId,
          title: r.title,
          coverUrl: r.coverUrl,
          rarity: r.rarity,
          acquiredAt: r.firstAcquiredAt.getTime(),
        })),
      };
    },
  ),
);

// ─────────────────────────────────────────────────────────────────────────────
// Write: record a pack rip
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Persist a rip's outcome.
 *
 * Responsibilities:
 *   • INSERT new `collection_cards` rows for first-time pulls.
 *   • Increment `quantity` for duplicates (ON CONFLICT).
 *   • Award shards for duplicates based on rarity.
 *   • Write a `pack_rips` audit row so we can replay / analyse later.
 *
 * Everything happens inside a single transaction so a mid-rip crash can't
 * leave the economy in an inconsistent state.
 */
export const recordRipFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown): RecordRipInput => {
    // Hand-rolled validation to avoid a zod dependency for one call site.
    if (typeof data !== "object" || data === null) {
      throw new Error("recordRip: body must be an object");
    }
    const { packId, pulledBookIds } = data as Record<string, unknown>;
    if (typeof packId !== "string") {
      throw new Error("recordRip: packId must be a string");
    }
    if (
      !Array.isArray(pulledBookIds) ||
      pulledBookIds.some((id) => typeof id !== "string")
    ) {
      throw new Error("recordRip: pulledBookIds must be an array of strings");
    }
    if (pulledBookIds.length === 0) {
      throw new Error("recordRip: pulledBookIds must be non-empty");
    }
    return { packId, pulledBookIds: pulledBookIds as Array<string> };
  })
  .handler(
    withErrorLogging(
      "recordRipFn",
      async ({ data }): Promise<RecordRipResult> => {
        const user = await getSessionUser();
        if (!user) {
          throw new Error("recordRip: not authenticated");
        }

        const database = await getDb();
        const { packId, pulledBookIds } = data;

        const cfg = await getEconomy();
        const packCost = cfg.packCost;
        const perDupe = cfg.dupeRefund.shardsPerDupe;

        // ── Structure note (Neon → D1) ────────────────────────────────────
        //
        // This was one `database.transaction()`. D1 has no interactive
        // transactions, so it is now three phases:
        //
        //   A. Reads and validation. No writes, so nothing to roll back.
        //   B. The debit, on its own, as an atomic compare-and-swap.
        //   C. Every remaining write, in one `db.batch()` — which D1 runs as
        //      a single atomic transaction.
        //
        // The seam between B and C is the one place this is weaker than a
        // real transaction: if C fails after B succeeded, the user has paid
        // and received nothing. That is handled explicitly with a
        // compensating refund below rather than left to chance.
        //
        // Ordering B before C (rather than folding the debit into C) is
        // deliberate. If the debit rode along inside C without its
        // affordability guard, two concurrent rips could both pay and
        // overdraw; if it rode along *with* the guard, the guard could fail
        // while the rest of the batch still granted the cards — a free pack.
        // Charging first, atomically, makes "paid but not delivered" the only
        // possible gap, and that one is repairable.

        // ── Phase A: reads and validation ────────────────────────────────

        // 1. Resolve the pack and its membership in one shot. The pack row
        //    gives us `creator_id` for the self-rip guard; the join against
        //    `pack_books` gives us the authoritative book set so we can
        //    reject pulls that include any book outside the pack. Doing this
        //    BEFORE the shard debit means a tampered request never costs the
        //    user anything.
        const packRows = await database
          .select({
            packId: packs.id,
            creatorId: packs.creatorId,
            bookId: packBooks.bookId,
          })
          .from(packs)
          .innerJoin(packBooks, eq(packBooks.packId, packs.id))
          .where(eq(packs.id, packId));

        if (packRows.length === 0) {
          throw new Error(`recordRip: pack ${packId} not found or empty`);
        }

        const creatorId = packRows[0].creatorId;
        if (creatorId && creatorId === user.id) {
          // Creators can't rip their own packs. Without this check a
          // creator could spend 50 shards on a pack of books they
          // already own and bank the dupe refunds — a low-effort grind
          // and an obvious self-deal once user packs ship publicly.
          throw new Error(`${SELF_RIP_PREFIX}cannot rip a pack you authored`);
        }

        const packBookIds = new Set(packRows.map((r) => r.bookId));
        for (const id of pulledBookIds) {
          if (!packBookIds.has(id)) {
            // The client computed `pullPack` and is reporting which
            // books to commit. We trust the count (5 in v1) but not
            // the identities — every committed id must belong to the
            // pack. Anything else is a tampered request.
            throw new Error(
              `${INVALID_PULL_PREFIX}book ${id} is not a member of pack ${packId}`,
            );
          }
        }

        // 2. Find which of the pulled books the user already owned BEFORE
        //    this rip. Combined with the in-rip dedup the classifier
        //    handles, this gives us correct new/dupe buckets even when
        //    the same book appears multiple times in one pull.
        const existing = await database
          .select({ bookId: collectionCards.bookId })
          .from(collectionCards)
          .where(
            and(
              eq(collectionCards.userId, user.id),
              inArray(collectionCards.bookId, pulledBookIds as Array<string>),
            ),
          );
        const ownedSet = new Set(existing.map((e) => e.bookId));

        // 3. Classify pulls. `classifyRip` is a pure helper covered by
        //    `src/__tests__/lib/cards/classify-rip.test.ts`.
        const { newBookIds: dedupedNewIds, duplicateBookIds } = classifyRip(
          pulledBookIds,
          ownedSet,
        );

        // Everything the writes need is now known, so it can all be computed
        // up front — including the rip's id. Generating it here rather than
        // reading it back from an INSERT ... RETURNING is what collapses the
        // write phase into a single batch: the dupe-refund rows can reference
        // the rip before it exists, and `shards_awarded` can be written once
        // with its final value instead of being backfilled.
        const ripId = crypto.randomUUID();
        const dupeCounts = new Map<string, number>();
        for (const id of duplicateBookIds) {
          dupeCounts.set(id, (dupeCounts.get(id) ?? 0) + 1);
        }
        const shardsAwarded =
          perDupe > 0 ? perDupe * duplicateBookIds.length : 0;

        // ── Phase B: charge for the pack ─────────────────────────────────
        //
        // Atomic compare-and-swap inside `spendShards`; refuses rather than
        // overdrawing when two rips race. Nothing else has been written yet,
        // so a refusal here leaves no debris.
        //
        // Note: we used to defensively upsert a `users` row here to cover the
        // case where the Supabase-era `handle_new_user` trigger hadn't fired.
        // That's no longer needed: Better Auth's
        // `databaseHooks.user.create.before` (see `src/lib/auth/server.ts`)
        // runs synchronously inside the OAuth callback and guarantees the
        // `users` row exists before any server fn can be called.
        const debit = await spendShards(database, user.id, packCost, {
          packId,
        });
        if (!debit.applied) {
          throw new Error(
            `${INSUFFICIENT_SHARDS_PREFIX}have=${debit.newBalance} need=${packCost}`,
          );
        }

        // ── Phase C: everything else, atomically ─────────────────────────

        const writes: Array<BatchStatement> = [];

        // Fresh collection rows. ON CONFLICT handles the theoretical race
        // where a concurrent rip inserts the same row.
        if (dedupedNewIds.length > 0) {
          writes.push(
            database
              .insert(collectionCards)
              .values(
                dedupedNewIds.map((bookId) => ({
                  userId: user.id,
                  bookId,
                  quantity: 1,
                  firstAcquiredFromPackId: packId,
                })),
              )
              .onConflictDoNothing({
                target: [collectionCards.userId, collectionCards.bookId],
              }),
          );
        }

        // Bump quantities for duplicates — one update per unique dupe id,
        // +N where N is how many times that id appeared in the pull.
        for (const [bookId, count] of dupeCounts) {
          writes.push(
            database
              .update(collectionCards)
              .set({
                quantity: sql`${collectionCards.quantity} + ${count}`,
                updatedAt: new Date(),
              })
              .where(
                and(
                  eq(collectionCards.userId, user.id),
                  eq(collectionCards.bookId, bookId),
                ),
              ),
          );
        }

        // The audit row. `duplicates` stores the COUNT of dupes, not the ids.
        writes.push(
          database.insert(packRips).values({
            id: ripId,
            userId: user.id,
            packId,
            pulledBookIds: pulledBookIds as Array<string>,
            duplicates: duplicateBookIds.length,
            shardsAwarded,
          }),
        );

        // Flat dupe refunds — one `dupe_refund` ledger row per dupe instance,
        // each tied back to the rip so we can later reconstruct "this rip
        // yielded 2 dupes worth 10 shards".
        //
        // Written directly rather than through `grantShards` because these go
        // inside the batch. That is safe precisely for `dupe_refund`: it is
        // uncapped, and it is not covered by the `shard_events_once_per_book_uq`
        // partial index, so `grantShards` would have done a plain insert with
        // no cap check and no conflict target — exactly this. Do not
        // copy this shortcut for a capped or index-covered reason.
        if (shardsAwarded > 0) {
          writes.push(
            database.insert(shardEvents).values(
              duplicateBookIds.map((bookId) => ({
                userId: user.id,
                delta: perDupe,
                reason: "dupe_refund",
                refBookId: bookId,
                refPackId: packId,
                refRipId: ripId,
              })),
            ),
          );
        }

        // Bump the pack's denormalized weekly-rip counter, a trending signal
        // on the discovery surface. `listPublicPacksFn` also re-derives this
        // from `pack_rips` over a rolling 7-day window, so the denorm is a
        // hot-path cache rather than the source of truth — drift resolves
        // itself the next time the read query runs.
        writes.push(
          database
            .update(packs)
            .set({ ripCountWeek: sql`${packs.ripCountWeek} + 1` })
            .where(eq(packs.id, packId)),
        );

        // Refresh the balance cache from the ledger. MUST be last: it sums
        // `shard_events`, so it has to see the dupe-refund rows above.
        writes.push(rebuildBalanceStatement(database, user.id));

        let newShardBalance = debit.newBalance;
        try {
          const results = await database.batch(
            writes as [BatchStatement, ...Array<BatchStatement>],
          );
          const balanceRows = results[results.length - 1] as Array<{
            shards: number;
          }>;
          newShardBalance = balanceRows[0]?.shards ?? debit.newBalance;
        } catch (err) {
          // The user has already paid (phase B) and the cards did not land.
          // Give the shards back so a transient D1 failure doesn't silently
          // cost them a pack. This is the one compensating write in the app;
          // if it also fails there is nothing further to do automatically, so
          // it is logged loudly for manual repair.
          try {
            await grantShards(database, user.id, "rip_refund", packCost, {
              packId,
            });
          } catch (refundErr) {
            console.error(
              "[tome/collection] rip refund FAILED — user was charged and " +
                "received nothing; manual correction required",
              { userId: user.id, packId, packCost, cause: refundErr },
            );
          }
          throw err;
        }

        return {
          newBookIds: dedupedNewIds,
          duplicateBookIds,
          shardsAwarded,
          packCost,
          newShardBalance,
        };
      },
    ),
  );

// ─────────────────────────────────────────────────────────────────────────────
// Read: single book detail
// ─────────────────────────────────────────────────────────────────────────────

export interface BookDetailPayload {
  /** Full public book metadata — same shape as `BookRow` with the id. */
  book: BookRow;
  /** Packs this book appears in, for "Found in" breadcrumbs. Unordered;
   *  the UI can sort by name if we ever ship many packs per book. */
  packs: ReadonlyArray<{ id: string; slug: string; name: string }>;
  /** The signed-in user's card-ownership state for this book, or null
   *  when anonymous. This is ownership only — reading-log state (status
   *  / rating / note) lives on `reading_entries` and is fetched via
   *  `getReadingEntryFn` in `src/server/reading.ts`. Keeping the two
   *  domains separate in the payload mirrors how they're separate in
   *  the schema. */
  ownership: {
    owned: boolean;
    quantity: number;
    firstAcquiredAt: number | null;
    firstAcquiredFromPackId: string | null;
  } | null;
}

/**
 * Fetch one book's full detail. Public — anonymous callers get the
 * book + pack list but `ownership` is always null. The catalog itself
 * is never secret; only the per-user overlay is.
 */
export const getBookFn = createServerFn({ method: "GET" })
  .inputValidator((raw: unknown): { bookId: string } => {
    if (typeof raw !== "object" || raw === null) {
      throw new Error("getBookFn: input must be an object");
    }
    const { bookId } = raw as Record<string, unknown>;
    if (typeof bookId !== "string" || bookId.length === 0) {
      throw new Error("getBookFn: bookId is required");
    }
    return { bookId };
  })
  .handler(
    withErrorLogging(
      "getBookFn",
      async ({ data }): Promise<BookDetailPayload | null> => {
        const database = await getDb();

        const [row] = await database
          .select({
            id: books.id,
            title: books.title,
            authors: books.authors,
            coverUrl: books.coverUrl,
            description: books.description,
            pageCount: books.pageCount,
            publishedYear: books.publishedYear,
            genre: books.genre,
            rarity: books.rarity,
            moodTags: books.moodTags,
          })
          .from(books)
          .where(eq(books.id, data.bookId))
          .limit(1);

        if (!row) return null;

        // Pack memberships — used for "Found in: Modern Fantasy Starter".
        // Safe to expose publicly since packs themselves are public.
        const packRows = await database
          .select({ id: packs.id, slug: packs.slug, name: packs.name })
          .from(packBooks)
          .innerJoin(packs, eq(packBooks.packId, packs.id))
          .where(eq(packBooks.bookId, data.bookId));

        // Owner overlay — only present when signed in AND the row exists.
        // Reading-log overlay (status / rating / note) is NOT loaded here;
        // the book detail page fetches that separately via
        // `getReadingEntryFn` so non-owners can still log books they
        // haven't ripped.
        const user = await getSessionUser();
        let ownership: BookDetailPayload["ownership"] = null;
        if (user) {
          const [entry] = await database
            .select({
              quantity: collectionCards.quantity,
              firstAcquiredAt: collectionCards.firstAcquiredAt,
              firstAcquiredFromPackId: collectionCards.firstAcquiredFromPackId,
            })
            .from(collectionCards)
            .where(
              and(
                eq(collectionCards.userId, user.id),
                eq(collectionCards.bookId, data.bookId),
              ),
            )
            .limit(1);

          ownership = entry
            ? {
                owned: true,
                quantity: entry.quantity,
                firstAcquiredAt: entry.firstAcquiredAt.getTime(),
                firstAcquiredFromPackId: entry.firstAcquiredFromPackId ?? null,
              }
            : {
                owned: false,
                quantity: 0,
                firstAcquiredAt: null,
                firstAcquiredFromPackId: null,
              };
        }

        return {
          book: row,
          packs: packRows,
          ownership,
        };
      },
    ),
  );
