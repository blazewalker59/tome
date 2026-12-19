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

export const RARITIES = [
  "common",
  "uncommon",
  "rare",
  "foil",
  "legendary",
] as const;
export type Rarity = (typeof RARITIES)[number];

export const CARD_STATES = ["proof", "reading", "bound"] as const;
export type CardState = (typeof CARD_STATES)[number];

/** How a card reached the binder. */
export const CARD_SOURCES = ["import", "pack", "daily"] as const;
export type CardSource = (typeof CARD_SOURCES)[number];

export const PACK_KINDS = ["daily", "puzzle", "first_edition"] as const;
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
 * hand-curated. `rarity` is a readership percentile frozen at seed time
 * (fewer Hardcover readers = rarer); `in_pool` marks books eligible for packs
 * and the puzzle (cover, enough ratings, not a box set, deduped).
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
    rarity: text("rarity", { enum: RARITIES }).notNull().default("common"),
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
    /** The reader's own rating, 0.5–5. Drives the card's finish. */
    rating: real("rating"),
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
