import { relations, sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// ──────────────────────────────────────────────────────────────────────────────
// Tome schema (Ex Libris + daily puzzle) on Cloudflare D1 (SQLite).
//
// Conventions: timestamps are epoch SECONDS (`mode: "timestamp"`, default
// `unixepoch()`); arrays are JSON text columns; enums are TypeScript-level
// (`text({ enum })` emits no CHECK). `casing: "snake_case"` maps the camelCase
// keys below to snake_case columns.
//
// The domain in one paragraph: `books` is the shared catalog, seeded from
// Hardcover (a book's id IS its Hardcover id). A user's `cards` are their
// copies of books, each in a state — proof (unread), reading, bound (read) —
// with a personal bookplate (reader number, date, rating). `packs` are earned
// (one daily, one for finishing the puzzle, one "first edition" after an
// import) and roll their cards server-side when opened. `daily_puzzles` stores
// each day's generated board so it never changes once someone has seen it;
// `daily_plays` records signed-in completions (the puzzle-pack grant).
// ──────────────────────────────────────────────────────────────────────────────

/** How shiny a copy is: rolled per card when pulled (see lib/cards/finish). */
export const FINISHES = ["standard", "foil", "holo", "mythic"] as const;
export type Finish = (typeof FINISHES)[number];

export const CARD_STATES = ["proof", "reading", "bound"] as const;
export type CardState = (typeof CARD_STATES)[number];

/** How a card reached the binder. */
export const CARD_SOURCES = ["import", "pack", "daily"] as const;
export type CardSource = (typeof CARD_SOURCES)[number];

/**
 * Where a pack came from. daily (showing up) and puzzle (finishing the daily)
 * are opened from a set you pick; reward packs (set milestones) come with
 * their set; first_edition holds five of your own imported books.
 */
export const PACK_KINDS = [
  "daily",
  "puzzle",
  "first_edition",
  "reward",
] as const;
export type PackKind = (typeof PACK_KINDS)[number];

export const PUZZLE_MODES = [
  "highest",
  "lowest",
  "closest",
  "exact",
  "middle",
  "author",
  "title",
] as const;
export type PuzzleMode = (typeof PUZZLE_MODES)[number];

// ──────────────────────────────────────────────────────────────────────────────
// Auth (Better Auth core schema, plural table names via `usePlural: true`)
// ──────────────────────────────────────────────────────────────────────────────

export const users = sqliteTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  // Better Auth core fields.
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .notNull()
    .default(false),
  image: text("image"),
  // Our app fields.
  username: text("username").notNull().unique(),
  displayName: text("display_name"),
  avatarUrl: text("avatar_url"),
  /** Hardcover username the library was imported from (null = never). */
  hardcoverUsername: text("hardcover_username"),
  importedAt: integer("imported_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

/**
 * Better Auth `session` table. One row per live session cookie.
 * Sessions cascade-delete with the user. Expired rows are swept by
 * Better Auth itself on each `getSession()` call.
 */
export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/**
 * Better Auth `account` table. One row per (user, oauth-provider) link
 * — e.g. a Google account connected to a Tome user. For email/password
 * auth this is where the password hash would live; we don't use that.
 */
export const accounts = sqliteTable(
  "accounts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", {
      mode: "timestamp",
    }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", {
      mode: "timestamp",
    }),
    scope: text("scope"),
    idToken: text("id_token"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("accounts_user_idx").on(t.userId),
    unique("accounts_provider_uq").on(t.providerId, t.accountId),
  ],
);

/**
 * Better Auth `verification` table. Short-lived rows used for email
 * verification, password reset, and OAuth state. Not user-cascaded — rows
 * are transient and Better Auth cleans them up by `expiresAt`.
 */
export const verifications = sqliteTable(
  "verifications",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

// ──────────────────────────────────────────────────────────────────────────────
// Catalog
// ──────────────────────────────────────────────────────────────────────────────

/**
 * One row per book (a Hardcover *work*, not an edition). Everything here is
 * derived from Hardcover by `src/lib/catalog/hardcover-map.ts`; nothing is
 * hand-curated. `in_pool` marks books eligible for the daily puzzle (cover,
 * enough ratings, not a box set, deduped). Packs draw from curated sets
 * instead (`sets` / `set_books`), and shine belongs to each copy (`cards.finish`).
 */
export const books = sqliteTable(
  "books",
  {
    /** Hardcover book id. */
    id: integer("id").primaryKey(),
    slug: text("slug"),
    title: text("title").notNull(),
    authors: text("authors", { mode: "json" })
      .$type<Array<string>>()
      .notNull()
      .default(sql`'[]'`),
    /** Lowercased, space-joined authors: a search key, never displayed. */
    authorsText: text("authors_text").notNull().default(""),
    coverUrl: text("cover_url"),
    description: text("description"),
    pages: integer("pages"),
    releaseYear: integer("release_year"),
    genre: text("genre").notNull(),
    /** Up to 3 community mood tags, mapped to Tome's vocabulary. */
    moods: text("moods", { mode: "json" })
      .$type<Array<string>>()
      .notNull()
      .default(sql`'[]'`),
    /** Hardcover average rating, 0–5, full precision. */
    rating: real("rating"),
    ratingsCount: integer("ratings_count").notNull().default(0),
    /** Hardcover users who marked it read. */
    readersCount: integer("readers_count").notNull().default(0),
    /**
     * The book's series and its place in it (Hardcover `book_series`, the
     * tightest non-compilation series). Null for standalones / unsynced.
     */
    seriesName: text("series_name"),
    seriesPosition: real("series_position"),
    /** Most-read English edition, from "Sync book details" (null: none). */
    englishEditionId: integer("english_edition_id"),
    detailsSyncedAt: integer("details_synced_at", { mode: "timestamp" }),
    /**
     * Set when that sync replaced the title or cover with the English
     * edition's (see src/lib/catalog/quality.ts); a reseed keeps them.
     */
    curatedAt: integer("curated_at", { mode: "timestamp" }),
    inPool: integer("in_pool", { mode: "boolean" }).notNull().default(false),
    fetchedAt: integer("fetched_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("books_pool_idx").on(t.inPool, t.ratingsCount),
    index("books_authors_text_idx").on(t.authorsText),
  ],
);

/** Per-book counter behind reader numbers ("Reader #212"). */
export const bookReaders = sqliteTable("book_readers", {
  bookId: integer("book_id")
    .primaryKey()
    .references(() => books.id, { onDelete: "cascade" }),
  count: integer("count").notNull().default(0),
});

// ──────────────────────────────────────────────────────────────────────────────
// Cards (a user's copies)
// ──────────────────────────────────────────────────────────────────────────────

export const cards = sqliteTable(
  "cards",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bookId: integer("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "restrict" }),
    state: text("state", { enum: CARD_STATES }).notNull().default("proof"),
    source: text("source", { enum: CARD_SOURCES }).notNull(),
    /** Pack id, puzzle date, or Hardcover username — what `source` refers to. */
    sourceRef: text("source_ref"),
    acquiredAt: integer("acquired_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    startedAt: integer("started_at", { mode: "timestamp" }),
    /** When it was read. Null on a bound card = "read before Tome", undated. */
    boundAt: integer("bound_at", { mode: "timestamp" }),
    /** Assigned on first binding; never reused, never changes. */
    readerNumber: integer("reader_number"),
    /** Bound from history (import / "I've read it") rather than read in Tome. */
    preTome: integer("pre_tome", { mode: "boolean" }).notNull().default(false),
    /** The reader's own rating, 0.5–5. Drives the card's edge (gilt/holo). */
    rating: real("rating"),
    /** This copy's finish: rolled when pulled, raised by duplicates. */
    finish: text("finish", { enum: FINISHES }).notNull().default("standard"),
    /** Duplicates toward the next finish tier (0–2). */
    polish: integer("polish").notNull().default(0),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.bookId] }),
    index("cards_user_state_idx").on(t.userId, t.state, t.boundAt),
    uniqueIndex("cards_reader_number_uq")
      .on(t.bookId, t.readerNumber)
      .where(sql`reader_number IS NOT NULL`),
  ],
);

// ──────────────────────────────────────────────────────────────────────────────
// Packs (earned only)
// ──────────────────────────────────────────────────────────────────────────────

export const packs = sqliteTable(
  "packs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: PACK_KINDS }).notNull(),
    /** Grant key: local date for daily/puzzle packs, "import" for first edition. */
    ref: text("ref").notNull(),
    /** Preset for first-edition packs; rolled server-side on open otherwise. */
    bookIds: text("book_ids", { mode: "json" }).$type<Array<number>>(),
    /** The set it's opened from: chosen by the player, preset on rewards. */
    setSlug: text("set_slug"),
    /** Reward packs: the hit slot's minimum finish. */
    hitFloor: text("hit_floor", { enum: ["foil", "holo", "mythic"] }),
    /** What opening produced: book, finish, and new/upgraded/polished/kept. */
    pulls: text("pulls", { mode: "json" }).$type<
      Array<{
        bookId: number;
        finish: Finish;
        outcome: "new" | "upgraded" | "polished" | "kept";
      }>
    >(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    openedAt: integer("opened_at", { mode: "timestamp" }),
  },
  (t) => [
    // One grant per (user, kind, key): a second claim is a no-op.
    uniqueIndex("packs_grant_uq").on(t.userId, t.kind, t.ref),
    index("packs_user_open_idx").on(t.userId, t.openedAt),
  ],
);

// ──────────────────────────────────────────────────────────────────────────────
// Sets (curated checklists packs are opened from)
// ──────────────────────────────────────────────────────────────────────────────

export const sets = sqliteTable("sets", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull(),
  pitch: text("pitch").notNull(),
  position: integer("position").notNull().default(0),
});

export const setBooks = sqliteTable(
  "set_books",
  {
    setSlug: text("set_slug")
      .notNull()
      .references(() => sets.slug, { onDelete: "cascade" }),
    bookId: integer("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "restrict" }),
    /** Collector number within the set, 1-based. */
    number: integer("number").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.setSlug, t.bookId] }),
    // One set per book: checklists never overlap.
    uniqueIndex("set_books_book_uq").on(t.bookId),
  ],
);

// ──────────────────────────────────────────────────────────────────────────────
// Daily puzzle
// ──────────────────────────────────────────────────────────────────────────────

/**
 * The generated puzzle for a Tome day, frozen on first request so a catalog
 * reseed can never change a board someone has already played. `data` is the
 * mode-specific puzzle (board + hidden answer) and never leaves the server
 * whole; see `src/lib/puzzle/types.ts`.
 */
export const dailyPuzzles = sqliteTable("daily_puzzles", {
  date: text("date").primaryKey(),
  mode: text("mode", { enum: PUZZLE_MODES }).notNull(),
  data: text("data", { mode: "json" }).$type<unknown>().notNull(),
  version: text("version").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

/** A signed-in player's finished game (win or loss). */
export const dailyPlays = sqliteTable(
  "daily_plays",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    /** The replayed moves: trios of book ids, or letters / full guesses. */
    moves: text("moves", { mode: "json" }).$type<Array<unknown>>().notNull(),
    hints: integer("hints", { mode: "boolean" }).notNull().default(false),
    won: integer("won", { mode: "boolean" }).notNull(),
    completedAt: integer("completed_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date] })],
);

// ──────────────────────────────────────────────────────────────────────────────
// Relations
// ──────────────────────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  accounts: many(accounts),
  cards: many(cards),
  packs: many(packs),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

export const cardsRelations = relations(cards, ({ one }) => ({
  user: one(users, { fields: [cards.userId], references: [users.id] }),
  book: one(books, { fields: [cards.bookId], references: [books.id] }),
}));
