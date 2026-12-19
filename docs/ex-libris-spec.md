# Ex Libris: product + system spec

> **As built: branch `feat/ex-libris` (2026-12-18).** The original proposal
> follows below, unchanged; where it differs, this section wins.
>
> **Decisions from the owner**
> - Daily puzzle = front door, rotating game types (now 7: Highest, Name the
>   Author, Closest, Lowest, Name the Title, Exact, Middle). See
>   `docs/daily-puzzle.md`.
> - Hardcover is the only data source and the only import path; the catalog
>   is reseeded from Hardcover inside the Worker (the token is a Worker secret).
> - Economy: packs only. One free pack per Tome day on sign-in plus one for
>   **completing** the daily puzzle (win or lose). Shards, the ledger, pack
>   prices and every other currency are gone (§5.4 is dropped: nothing needs
>   a second currency once packs can't be bought and dupes can't happen).
> - The database was rewritable: clean schema, single migration, old data and
>   concepts deleted rather than migrated (§8/§9 are superseded by
>   `docs/launch-runbook.md`).
> - Admin demo mode for the owner only (ADMIN_EMAILS, server-enforced).
>
> **Built differently from the proposal**
> - Packs never contain books you already hold, so there are no dupes and no
>   "pass a proof" refund (§5.3/§5.4).
> - Binding a book earns no pack (the user's economy decision); reading is
>   rewarded by the bookplate, reader number and finish only.
> - Rarity is a single scale: **readership rarity**, i.e. fewest Hardcover
>   readers = rarest (Common 45% · Uncommon 30% · Rare 15% · Holo Foil 7% ·
>   Mythic 3% of the pool), frozen at reseed time. The proposal's separate
>   "book rarity" (popularity) gem is dropped.
> - No CSV import and no "pick favourites" path (Hardcover-only); the puzzle's
>   "keep today's books / mark the ones you've read" is the non-Hardcover way in.
> - Sets, Shelves (decks), year-in-review and social are not built yet (§6.2–6.4, §7 phases 6–7).
> - Card states: proof → reading → bound ("set aside" returns reading → proof;
>   DNF isn't a state). Bound is permanent; re-rating is allowed.
>
> **Defaults chosen for the open questions (§13); change any of them**
> 1. Hints: optional toggle, **off** by default, locked once you guess,
>    flagged in the share string.
> 2. Card face shows readership rarity (one scale).
> 3. Import reads the user's **public** Hardcover shelves by username with
>    Tome's server token; users never paste a token. (Unverified until the
>    first production probe; the query has fallbacks.)
> 4. Packs earned only; no shard shop.
> 5. Reading is honor-system with personal-only rewards (nothing competitive
>    depends on it).
> 6. Old rarities are irrelevant: the database was reset.
> 7. Puzzle pool: up to 2,000 most-read Hardcover books with ≥50 ratings
>    (rating modes use the ≥100-rating subset), deduped, covers required.
> 8. Day boundary: global midnight **America/New_York**; no public archive.
> 9. Exact mode stays tail-only (structural); Closest moved to per-book
>    distance so mid-range targets work.
> 10. Puzzle completion (not victory) earns the pack.

---


*Design doc, 2026-12-18. Status: proposal for review. Nothing here is implemented except the daily puzzle prototype (branch `proto/daily-puzzle`).*
*Context: [`options.md`](./options.md) (Direction B), [`audit.md`](./audit.md), puzzle prototype in [`puzzle/`](./puzzle/).*

---

## 0. The shape of the new Tome, in one screen

```
                ┌──────────────────────────── FRONT DOOR (daily, no account) ───┐
                │  Tome Daily: 15 books, find the trio averaging ★4.19          │
                │  → share result  → "save today's 15" / "I've read these"      │
                └──────────────────────────────┬─────────────────────────────────┘
                                               │ sign in to keep cards
┌──────────────────────────────────────────────▼─────────────────────────────────┐
│ EX LIBRIS (long-term collection layer)                                         │
│                                                                                │
│   PROOF (unread)  ──start──▶  READING  ──finish──▶  BOUND (your card)          │
│      ▲                                                   │                     │
│      │ packs · daily puzzle · gifts · sets               │ plate: reader #,    │
│      │                                                   │ date, rating finish │
│   import / pick favourites ───────────────────────────────┘ (history = bound)  │
│                                                                                │
│   Binder = everything you own · Shelf timeline = what you've read, by year     │
│   Sets = long-term goals · Shelves (ex-"decks") = curated, shareable, rippable │
└────────────────────────────────────────────────────────────────────────────────┘
```

**Principles**

1. **The daily puzzle is the hook; the binder is the reason to stay.** Nothing in the daily loop requires an account, a reading history, or currency.
2. **Your card = your reading.** A card's *identity* is the book (shared); its *plate* is yours (state, date, reader number, rating finish, provenance).
3. **Never pay for unverifiable claims with anything that matters to someone else.** Reading is honor-system, so reading rewards are personal (your plate, your timeline, a capped bonus pack) and never feed leaderboards. Competitive surfaces (puzzle streaks/scores) are server-verified.
4. **Past reading is valuable on day one.** Import or picking favourites makes a real binder in a minute.
5. **Every card is about one book, truthfully.** Per-book mood tags and genres sourced from Hardcover, not cycled per pack.

---

## 1. Glossary

| Term | Meaning |
|---|---|
| **Book** | Global catalog row (`books`). Hardcover-sourced metadata. Same for everyone. |
| **Card** | A user's copy of a book: one per (user, book). Has a **state** and a **plate**. |
| **Proof** | Card state: you own it, haven't read it. ("Uncorrected proof" is a real publishing object: an advance copy before the final binding.) Desaturated art, proof stamp. |
| **Reading** | Card state: in progress. Proof + ribbon bookmark. |
| **Bound** | Card state: you've read it. Full-colour "finished" card with your plate. *This is the "full card" in the user's brief.* |
| **Plate** | The personal layer printed on a bound card: reader number, date bound, your rating → finish, provenance, optional one-line note. |
| **Reader number** | "#212": you were the 212th Tome reader to bind this book. |
| **Finish** | Cosmetic tier from *your* rating: plain → gilt edge → holo. |
| **Provenance** | How the card reached you: *your shelf* (import), *pack: Modern Fantasy*, *Daily #18*, *gift from @sam*. |
| **Pack** | 5 cards drawn from a curated pool. Arrive as proofs, or as bound if you've already read the book. |
| **Set** | A defined list of books (editorial or automatic) tracked as progress. |
| **Shelf** | A user-curated, shareable list of cards. Replaces "deck"/user pack. Can be ripped by others as a pack. |

---

## 2. Onboarding

Target: **first fun in under 60 seconds with no account; a binder that's about *you* within 2 minutes of signing in.**

### 2.1 Anonymous (the front door)

1. Land on `/daily` (also the home hero). Play: 15 books, 4 guesses.
2. The reveal screen shows all 15 with ratings. Two new controls on the reveal:
   - **"I've read these"**: tap covers to mark books you've read (multi-select).
   - **"Save today's 15"**: one tap.
   Both say *"Sign in to keep them in your binder."* Selections persist in localStorage and are claimed on sign-in.
3. Sign in (Google, as today) → the claimed books become cards: the ones you marked **bound** (provenance *Daily #18*, date unknown → "read before Tome"), the rest **proofs**.

This makes the puzzle a better onboarding funnel than any form: the user has *already* triaged 15 well-known books by the time they're asked to sign up.

### 2.2 Signed-in first run: "Your first edition"

Shown once, skippable, re-openable from the binder.

| Path | How | Result |
|---|---|---|
| **A. Import from Hardcover** | Enter your Hardcover username; we read your *public* "Read" and "Want to Read" lists via the Hardcover API with Tome's server token. | Read → bound (with real finish dates + your Hardcover rating as finish). Want to Read → proofs. |
| **B. Import a CSV** | Upload a reading-history CSV export from another reading app (title, author, ISBN, date read, rating columns). Matched to Hardcover by ISBN, then by title+author search. Never named after any specific competitor in UI copy; just "a CSV export from another reading app". | Same as A. Unmatched rows shown for manual pick or skip. |
| **C. Pick favourites** | Cover grid (popular books from the snapshot/catalog, grouped by genre) + search. "Tap 5+ books you've read and loved." | Bound cards, finish = holo (they're favourites), date = "before Tome". |

Then the **First Edition rip**: the existing tear-open + reveal animation, but the 5 cards are *your own* books, revealed in ascending reader rarity (deep cuts last). Remaining imports are "filed" with a counter: *"+137 more filed to your binder"*.

Then: **your first discovery pack** (free), which teaches proofs.

### 2.3 Import details and limits

- Hardcover rate limit (60 req/min, single FIFO queue) → imports run as a **background job** (Queue/Durable Object or chunked server fn with resume), 1 request fetches a page of the user's books with nested book data (depth ≤ 3). A 500-book shelf ≈ 5–10 requests.
- Books not yet in `books` are ingested on the fly (existing `ingest` path), flagged `ingested_by_user_id`.
- Dedupe by Hardcover book id; editions collapse to the work.
- Cap first import at 2,000 books; more on request.
- **Open:** whether Hardcover's API exposes other users' public lists to a third-party token (verify). Fallback is CSV + "connect your own Hardcover token" (paste), which we must store encrypted or use once and discard.

---

## 3. The card model

### 3.1 States and transitions

```
             (pack / daily / gift / set reward / "want to read" import)
                                 │
                                 ▼
          ┌────────── PROOF ──────────┐
          │    start reading          │ mark finished (skip reading)
          ▼                           │
       READING ──── mark finished ────┤
          │                           ▼
          │ abandon (DNF)           BOUND ◀── import "read" / "I've read these" / pick favourites
          ▼                           │
   PROOF (with "set aside" stamp)     │ re-read → bind count +1 ("2nd reading" stamp)
                                      │ un-finish (mistake) → back to READING, plate kept 24h then cleared
```

- One card per (user, book). Pulling a book you already hold never creates a second card (see dupes, §5.4).
- **Bound is sticky.** Re-reads stack on the same card (bind count, latest date shown, history kept).
- DNF is allowed and honest: card returns to proof with a "set aside" stamp, no penalty.

### 3.2 What a card shows

**Face (all states)**: cover art, title, author(s), genre, publication year, page count, **up to 3 mood tags** (per book, §4), **book rarity** gem (global).

**Proof treatment**: art at ~35% saturation, diagonal "PROOF" stamp, provenance line ("from Modern Fantasy · Dec 18"). Tapping offers: *Start reading* · *Mark read* · *Pass* (removes the card, refunds shards §5.4).

**Reading treatment**: proof + ribbon, "since Dec 18".

**Bound treatment**: full colour plus the **plate**, a strip at the bottom styled as a bookplate:

```
  ┌──────────────────────────────────┐
  │ EX LIBRIS · NEW READER           │
  │ Reader #212 · Bound 14 Dec 2026  │
  │ ★★★★★  "Read it in two sittings" │
  │ from: your shelf                 │
  └──────────────────────────────────┘
```

- **Finish** (frame treatment) from *your* rating: no rating / 1–2★ = cloth (plain), 3★ = foil-stamped title, 4★ = gilt edge, 5★ = holo (the existing Holo Night foil shader). The best-looking cards in your binder are the books *you* loved, not the books the internet loved.
- **Reader rarity** badge (bound only), §4.3.

**Back** (flip): description, your note, full reading history (dates per reading), provenance chain, sets this card counts toward, "N Tome readers have bound this".

### 3.3 Reader numbers

- Assigned on the **first** transition to bound for that (user, book), from a per-book counter (`book_reader_counters`). Immutable afterwards, even after un-finish beyond the 24h grace.
- Imported / pre-Tome binds get numbers too, flagged `pre_tome` and shown as "Reader #212 · before Tome". This rewards early adopters, which is fine and on-brand ("first edition").
- Anti-farm: numbers have no economic value. The worst case is someone holding a vanity "#1" on a book they didn't read. Acceptable; revisit if social features make it matter.

---

## 4. How cards derive from each book (and fixing mood tags)

### 4.1 Source of truth: Hardcover

| Field | Source | Notes |
|---|---|---|
| title, subtitle, authors, cover, pages, year, description | Hardcover `books` (+ `contributions`, `cached_image`) | As today (`bookResponseToRow`). Strip marketing subtitles ("Special Collector's Edition") from display. |
| average rating, ratings count | Hardcover `rating`, `ratings_count` | Already stored (`average_rating` as text, full precision in `raw_metadata`). Used by the puzzle and book rarity. |
| readers count | Hardcover `users_read_count` (verify field name) | New. Input to reader rarity. |
| **genre** | Hardcover `cached_tags.Genre` (community-voted) → mapped to Tome's genre slugs (`normalizeGenre` / `genreFromTags` in the prototype) | Replaces per-pack editorial genre. Editorial override column kept for corrections. |
| **mood tags** | Hardcover `cached_tags.Mood` (community-voted, with counts) → top 3 by vote count after mapping to Tome's controlled vocabulary | Replaces `moodTagsForIndex(def.moodTagPool, i)` (the per-pack cycling, `scripts/seed-editor-packs.ts:323`) that produced *It Ends with Us* = "Escapist · Witty · Cozy". If a book has <2 mood votes, show none rather than guess. |
| content warnings | Hardcover `cached_tags` (if present) | Optional, back of card only. |

**Mood vocabulary**: keep ~20 Tome moods; maintain a mapping table from Hardcover's mood tags (e.g. "adventurous", "dark", "emotional", "funny", "hopeful", "informative", "inspiring", "lighthearted", "mysterious", "reflective", "relaxing", "sad", "tense") to Tome display words. Pure function + unit tests, same pattern as `normalizeGenre`.

### 4.2 Book rarity (global): keep, but freeze

- Keep the existing 5 tiers and names (Common · Uncommon · Rare · Holo Foil · Mythic) and the "beloved-heavy" score (avg × count) for **pack draw weighting and the gem on the card face**.
- **Freeze** tiers once assigned (recompute only for new books, or on an explicit, announced rebalance). Today `db:rebucket` is a global percentile, so adding books silently reshuffles everyone's rarities.
- Compute percentiles against a large reference set (the Hardcover snapshot of the top ~5k books, not just Tome's catalog) so tiers mean "rare among books", not "rare among the 79 we've ingested".

### 4.3 Reader rarity (personal, bound cards only)

How unusual it is that **you** read this book. Fixes "Mythic = airport bestseller":

- Score = inverse percentile of readers count (Hardcover `users_read_count`, later blended with Tome bind counts once Tome has thousands of readers).
- Badges: **Shared favourite** (top 10% most-read) · *(no badge)* · **Deep cut** (bottom 25%) · **Rare find** (bottom 5%).
- Shown on the plate and used by the First Edition reveal order and binder sort ("rarest reads").

---

## 5. Economy

No money, ever. One soft currency (keep the name **shards**), packs, and cosmetic outcomes.

### 5.1 Where packs come from

| Source | Amount | Gate / cap | Verified? |
|---|---|---|---|
| **Daily free pack** | 1/day | Banks up to 3 | n/a |
| **Daily puzzle played** (signed in) | +1 pack on win; on loss, the answer trio is added as proofs | 1/day | Server-verified game |
| **Puzzle streak** | 7-day streak → a themed "Daily Shelf" pack | Weekly | Server-verified |
| **Binding a book** | +1 pack | 3/week (as today's finish cap) | Honor system, capped |
| **Completing a set** | Set reward (pack or cosmetic plate style) | Per set | Derived from cards |
| **First Edition** (onboarding) | 1 First Edition rip + 1 discovery pack; +1 pack per 25 imported books, max 4 | Once | n/a |

Expected: a casual user gets ~1.5–2 packs/day if they play the puzzle; an avid reader gets a few more per week. A tap-farmer gains at most 3 packs/week and only fills their own binder with lies.

### 5.2 What goes away

- **Pack price in shards**: packs are earned, not bought. (Shards keep one job, §5.4.)
- **Welcome grant 200 shards**: replaced by First Edition.
- **`start_reading` +5 shards**: removed (pure tap-farm). Starting a book only changes card state.
- **Retroactive-finish suppression**: no longer needed. Past reading is valuable through the binder, not currency.

### 5.3 Pack contents

- 5 cards from a curated pool (editorial packs, Shelves, Daily Shelf). Weighted by book rarity as today (`PULL_WEIGHTS`), **rolled server-side** (fixes today's client-side roll/reroll).
- **Each card lands in the right state**: if you've already bound that book (e.g. via import), it arrives as a *"you've read this"* reveal beat: the plate animates on, and it's not counted as a dupe. Your history keeps making packs feel personal.
- Pack pools prefer books you **don't** hold (soft bias), so packs stay mostly discovery.

### 5.4 Shards (one job: targeted discovery)

- Earned: duplicate pulls (by tier: 2/3/5/10/25), passing on a proof (+2), set completion bonuses.
- Spent: **pick a specific proof** from any pack/set you've seen (cost by tier, 2× yield, as SPEC §5 intended), or **re-roll** today's free pack (once/day).
- The ledger (`shard_events`) stays. New reasons: `dupe`, `pass_proof`, `set_bonus`, `pick_card`, `reroll`, plus a `pack_grant` event family in a sibling `pack_events` ledger (same pattern) for earned packs.

---

## 6. Binder, sets and shelves: the long-term layer

### 6.1 Binder views

| View | What | Why it retains |
|---|---|---|
| **Shelf timeline** (default for bound) | Bound cards by year/month read, with yearly counts | Your reading life at a glance. The "Wrapped" source. |
| **Proofs** | Your TBR as cards, sortable by provenance/date/genre | Replaces the separate reading log list |
| **Sets** | Progress bars (existing set UI) | Long goals |
| **All** | Everything, filters (state, genre, mood, rarity, reader rarity) | Collector browse |

The reading log route (`/library/reading`) merges into the binder: state changes happen on the card.

### 6.2 Sets

- **Editorial sets**: "Hugo Best Novel 2015–2024", "Booker shortlist 2025", "Modern Fantasy starter" (existing packs become sets too).
- **Automatic sets**: an author's complete novels, decades ("a book from every decade since 1950"), genres, "every book from Daily puzzles you've played".
- A set counts **bound** cards; proofs show as "in hand". Completion → reward (§5.1) + a set badge on the profile.

### 6.3 Shelves (ex-"decks" / user packs)

- A Shelf is a named, ordered list of your cards (bound or proof) with an optional note per card. Shareable public page. **Rippable by others as a pack** (the existing deck-as-pack idea, kept).
- Composition rules relaxed: min 5 books, no rarity quotas, no 3-finished-books gate (spam control → rate limit + report link).
- Gifting a proof to a friend (later phase) is a one-card Shelf sent by link.

### 6.4 Year in review

Auto-generated from the timeline: books bound, pages, genres/moods, rarest find, favourite (5★) holos, puzzle stats. Shareable image (reuse the puzzle share pattern).

---

## 7. How the daily puzzle feeds Ex Libris

| Puzzle moment | Ex Libris effect |
|---|---|
| Reveal screen | "I've read these" multi-select → **bound** cards (provenance *Daily #N*) |
| Reveal screen | "Save today's 15" → **proofs** (one tap) |
| Win (signed in) | +1 pack; the answer trio gets a *"Daily #N solver"* stamp on their plates |
| Loss (signed in) | Answer trio added as proofs ("the ones that got away") |
| Streak 7 | Daily Shelf pack (books from the week's boards) |
| Archive | Automatic set "Daily archive": every book from boards you've played |
| Book detail | "Appeared in Daily #18 · average ★4.07 · 1,203 ratings" |

The puzzle uses the **same Hardcover snapshot** as the catalog backbone: puzzle books are ingested into `books` lazily when a user saves/binds one.

---

## 8. Data model changes

Additive first; nothing destructive until the new flow is proven.

```sql
-- Cards gain state + plate. collection_cards already = one row per (user, book).
ALTER TABLE collection_cards ADD COLUMN state TEXT NOT NULL DEFAULT 'proof';  -- proof|reading|bound|set_aside
ALTER TABLE collection_cards ADD COLUMN bound_at INTEGER;          -- first bind (epoch s); NULL if never
ALTER TABLE collection_cards ADD COLUMN last_bound_at INTEGER;
ALTER TABLE collection_cards ADD COLUMN bind_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE collection_cards ADD COLUMN reader_number INTEGER;     -- assigned on first bind
ALTER TABLE collection_cards ADD COLUMN pre_tome INTEGER NOT NULL DEFAULT 0;
ALTER TABLE collection_cards ADD COLUMN provenance TEXT;           -- JSON: {kind:'pack'|'daily'|'import'|'pick'|'gift'|'set', ref}
ALTER TABLE collection_cards ADD COLUMN rating INTEGER;            -- 1..5, drives finish
ALTER TABLE collection_cards ADD COLUMN note TEXT;

CREATE TABLE book_reader_counters (book_id TEXT PRIMARY KEY REFERENCES books(id), next_number INTEGER NOT NULL);
CREATE TABLE card_readings (id TEXT PRIMARY KEY, user_id, book_id, started_at, finished_at, source TEXT); -- history of each reading

ALTER TABLE books ADD COLUMN readers_count INTEGER;               -- Hardcover users_read_count
ALTER TABLE books ADD COLUMN genre_source TEXT;                   -- 'hardcover'|'editorial'
ALTER TABLE books ADD COLUMN mood_source TEXT;                    -- 'hardcover'|'editorial'|'none'
ALTER TABLE books ADD COLUMN rarity_frozen_at INTEGER;

CREATE TABLE pack_events (...same shape as shard_events: user_id, delta, reason, ref_*, created_at...);
CREATE TABLE imports (id, user_id, source 'hardcover'|'csv'|'pick', status, totals JSON, created_at, finished_at);
CREATE TABLE daily_plays (user_id, date, difficulty, guesses JSON, status, hints INTEGER, finished_at, PRIMARY KEY(user_id, date)); -- server-side streaks/stats for signed-in players
CREATE TABLE sets (id, slug, name, kind 'editorial'|'auto', rule JSON, reward JSON);
CREATE TABLE set_books (set_id, book_id, position);
```

`reading_entries` stays during transition as a **compatibility view of card state** (written in lockstep), then is retired in phase 5.

---

## 9. Migration of existing data

Production today: 1 user, 79 books, 5 editorial packs, 3 owned cards, 7 reading entries, 0 user packs, 0 follows. Risk is low, but every step is written to be safe at any scale.

| Existing | Becomes | How | Destructive? |
|---|---|---|---|
| `collection_cards` rows | Cards | `state = 'bound'` if a `reading_entries` row is `finished` for the same (user, book), `'reading'` if `reading`, else `'proof'`. Provenance from `first_acquired_from_pack_id`. | No (additive columns) |
| `reading_entries` with no card | Cards | Insert a card per entry (finished → bound with `bound_at = finished_at`, reading → reading, tbr → proof; provenance `{kind:'log'}`) | No |
| Ratings/notes on `reading_entries` | `collection_cards.rating/note` | Copy | No |
| Reader numbers | Assign in `bound_at` order per book | One-off script, local first | No |
| `books.genre` (editorial, `sci-fi`/`science-fiction` split) | Hardcover-derived genre | Refetch `cached_tags` for all books; write `genre` + `genre_source`; keep editorial override where an admin set one | **Overwrites** curated genre → snapshot the old values into `raw_metadata.editorial` first |
| `books.mood_tags` (per-pack cycled) | Hardcover mood tags | Same refetch | **Overwrites** (intentionally: current values are wrong) |
| `books.rarity` | Frozen tier against reference set | Recompute once, set `rarity_frozen_at` | **Changes visible rarity** of existing cards. Announce it, or grandfather owned cards (open question) |
| 5 editorial packs | Discovery packs + matching sets | Unchanged rows; add `sets` entries | No |
| User packs (0 in prod) | Shelves | Same table, relax composition validator | No |
| Shard balances | Kept | Existing balance carries over; spending changes meaning (§5.4) | No |
| Ledger reasons `welcome_grant`, `start_reading`, `finish_reading`, `rip` | Historical | Kept as history; stop emitting `start_reading`/`welcome_grant`/`rip` debits | No |
| Follows / feed | Kept | Feed gains "bound a Deep cut", "completed a set" events later | No |

**Production writes need explicit owner approval per step**, run through dedicated scripts with the `scripts/_db.ts` remote banner. **Never** via `db:seed-editor-packs`. Order: migration (additive) → backfill script on local D1 with a copy of prod data → owner review → remote run.

---

## 10. Code: reuse, replace, remove

| Area | Files | Plan |
|---|---|---|
| Hardcover client | `src/server/hardcover.ts`, `src/lib/cards/hardcover.ts`, `src/lib/hardcover/rank.ts` | **Reuse**; extend query with `cached_tags`, `users_read_count`; add user-list query for import |
| Puzzle | `src/lib/puzzle/*`, `src/server/daily.ts`, `src/routes/daily.tsx`, `scripts/puzzle-*` (prototype) | **Promote** after review; add `daily_plays` for signed-in stats |
| Card UI | `src/components/cards/Card.tsx`, `lib/cards/style.ts`, `ui/holo-tilt.ts` | **Extend**: proof / reading / bound treatments, plate, finish-from-rating (holo shader reused) |
| Pack reveal | `components/cards/PackRip.tsx`, `rip/RipPackShell.tsx`, `Booster.tsx` | **Reuse** for First Edition + discovery packs; move roll server-side; fix the dupe-stamp and swallowed-summary bugs (audit §7) |
| Pulls | `lib/cards/pull.ts`, `classify-rip.ts` | **Reuse** weights; classification becomes "new proof / already bound / dupe" |
| Rarity | `lib/cards/rarity.ts`, `scripts/rebucket.ts` | **Keep** tiers; add freeze + reference set; **add** reader rarity |
| Ledger | `lib/economy/ledger.ts`, `config.ts`, `defaults.ts` | **Reuse**; new reasons; add `pack_events`; config gains pack-grant caps |
| Reading log | `server/reading.ts`, `routes/library.reading.tsx` | **Replace** with card-state transitions (keep grant-cap logic for bind rewards). Route redirects to binder Proofs view |
| Binder | `routes/library.collection.tsx`, `RarityGemRow.tsx` | **Extend**: timeline, proofs, sets |
| User packs | `server/user-packs.ts`, `lib/packs/composition.ts`, `unlock.ts`, `routes/packs.*` | **Rename to Shelves**; relax composition; **remove** publish unlock |
| Economy surfaces | Header shard pill, rip cost gates, "not enough shards" wall | **Remove** pack price gate; pill shows packs available |
| Social | `server/social.ts`, `routes/feed.tsx`, `FollowButton` | **Keep**; new event types later |
| Seed scripts | `scripts/seed-editor-packs.ts` (`moodTagsForIndex`) | **Remove mood cycling**; seed from Hardcover tags (local by default; prod only with approval) |
| Admin | `routes/admin.*`, `server/admin.ts`, `catalog.ts` | **Keep**; add genre/mood override fields |

---

## 11. Phased build plan

| Phase | Scope | Effort | Ships value? |
|---|---|---|---|
| **0. Stabilise** | Fix rip bugs (dupe stamp, swallowed summary, stale balance), server-side roll | S (2–3 days) | Yes |
| **1. Daily puzzle live** | Promote prototype; Hardcover snapshot of 400–600 books (needs the token in `.env.local`); daily_plays for signed-in streaks; OG share image; puzzle on home + nav | S–M (1–1.5 wk) | **Yes, the new front door** |
| **2. Card states** | Migration (§8), state transitions on card detail + binder, proof/bound/plate UI, reader numbers, finish-from-rating; reading log → card states; puzzle reveal "save / I've read these" | M (2–3 wk) | Yes |
| **3. Truthful cards** | Hardcover `cached_tags` → genre + moods; mood vocab mapping; refetch backfill; rarity freeze + reference set; reader rarity | S–M (1 wk) | Yes |
| **4. First edition onboarding** | Pick favourites (C) first, then CSV import (B), then Hardcover import (A, after API check); First Edition rip; background import job | M (2–3 wk) | Yes |
| **5. New economy** | Daily free pack + banking, pack_events, bind/puzzle/streak grants, remove pack price + start grant, shard job = pick/reroll/pass | S–M (1–1.5 wk) | Yes |
| **6. Long-term layer** | Shelf timeline, sets (editorial + auto + daily archive), Shelves rename + relaxed rules, year in review | M (2–3 wk) | Yes |
| **7. Social (later)** | Shelf compare, gift a proof, feed events, club shelves | M | — |

Phases 1 and 3 can run in parallel. Phase 2 is the critical path. Rough total to a coherent v2 (0–6): **~10–14 weeks** of focused solo work.

**Success signals to watch**: D1/D7 return rate of puzzle players; % of puzzle finishers who sign in; cards created per new account in first session (target ≥ 20); weekly bound cards per active user; share-copy rate.

---

## 12. Risks

| Risk | Mitigation |
|---|---|
| The puzzle is fun but doesn't convert to the binder | Reveal-screen "I've read these" is the bridge; test copy; measure sign-in rate from reveal |
| Hardcover data gaps (moods missing, genres noisy, ratings compressed 3.5–4.7) | Show fewer tags rather than wrong ones; editorial overrides; puzzle difficulty tuned for the compressed range |
| Hardcover API terms/limits for imports and data display | Confirm ToS for redistribution, attribution and caching before public launch (SPEC already flags this); attribution on every puzzle/card surface |
| "Goodreads with holo": loses game feel | Puzzle carries the game; reveals/packs/finishes keep the collectible feel; sets give goals |
| Rarity changes upset existing users | Freeze tiers; grandfather owned cards if needed |
| Import privacy (reading history is personal) | Binder private by default; public profile shows only what you opt in; never send user data to third parties |

---

## 13. Open questions for you (ranked)

1. **Hint mode: default on, off, or a separate "easy" mode?** In the prototype, hints make medium days near-trivial by guess 3 (two confirmed books, one left). Options: hints off by default and marked in the share string (current); hints as the Mon/Tue difficulty; or hints cost a guess.
2. **Should rarity on the card face be book rarity (global, beloved-heavy) or reader rarity (how unusual it is that you read it)?** The spec shows both (gem = book, plate badge = reader). Simpler would be to pick one.
3. **Hardcover import path:** OK to read users' public Hardcover lists with Tome's server token (if the API allows), or require users to paste their own token / use CSV only?
4. **Pack price:** confirm packs become earned-only (no shard price), and shards shrink to "pick a specific card / reroll".
5. **Reading verification stance:** confirm "honor system, capped, personal-only rewards" (no attempt to verify reading).
6. **Existing rarity changes:** OK to recompute tiers against a large reference set (visible changes to the 79 existing books), or grandfather?
7. **Puzzle data scope:** the prototype uses 58 books. For launch, how broad: top ~500 most-rated on Hardcover (mainstream, recognisable) or a curated mix including older classics/non-English? Breadth affects difficulty and fairness.
8. **Decks → "Shelves" rename and dropping the 10-book/rarity-quota publish rules:** agree?
9. **Timezone:** puzzle day = player's local date (prototype) vs a global UTC day (everyone shares the same number at the same moment, simpler streaks).
10. **Puzzle answers live only in the tails** (structural: unique trios at two decimals only exist where averages are sparse). Acceptable, or explore variants (3-decimal target, "closest trio wins" scoring, 12-book boards)?
