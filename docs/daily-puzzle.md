# Tome Daily: rating puzzle (prototype)

Fifteen books, each with a hidden Hardcover average rating. Find the one trio whose average (two decimals) equals the target, in four guesses. Public at `/daily`; no account.

## Run it

```bash
bun install
cp .dev.vars.example .dev.vars        # any BETTER_AUTH_SECRET works locally
bun run db:migrate:local              # only needed for the rest of the app
bun run dev                           # → http://localhost:3000/daily
```

- `/daily` resolves the player's local date; `?date=YYYY-MM-DD` picks a day; `?difficulty=easy|medium|hard` forces a tier. Prev/next/difficulty chips under the board are prototype-only.
- Progress is saved per day in localStorage. "Prototype: replay today" on the result panel resets it, so you can replay a day with hints on or off.

## Data

`src/server/puzzle/snapshot.json` is the offline book pool (server-only: it holds the hidden ratings and is never imported by client code). Build it with:

```bash
bun run puzzle:snapshot                        # live Hardcover API: needs HARDCOVER_API_TOKEN in .env.local or .dev.vars
bun run puzzle:snapshot -- --pages 5           # 5 × 100 most-rated books (5 requests, rate-limited by the shared client)
bun run puzzle:snapshot -- --d1-export <file>  # from Tome's cached Hardcover rows (see script header)
```

Books need ≥100 Hardcover ratings (`--min-ratings` to change). The committed snapshot was bootstrapped from Tome's cached Hardcover rows (58 books) because no API token was available locally. Re-run with a token to get a few hundred.

## Generator

`src/lib/puzzle/generate.ts`, pure and seeded by date (FNV-1a → mulberry32), versioned (`GENERATOR_VERSION`).

- Ratings are integer cents. A trio's displayed average is `round(sum / 3)`, which never ties.
- Board: a few beloved (top quintile) + a few low-rated (bottom quintile) + a middle cluster. The cluster's width is the difficulty dial. ≤4 per genre, 1 per author, no duplicate titles.
- Answer: all 455 trios enumerated. Eligible = unique displayed average, minimum gap to the next trio, near-miss density (trios within ±5¢) in the tier's band, not among the tier's `edge` most extreme trios, and on today's coin-flipped side (high/low tail). If nothing qualifies after 400 boards, it falls back to uniqueness-only (`stats.relaxed`; never observed over 3 years).
- Schedule: Mon/Tue easy · Wed/Thu/Sun medium · Fri/Sat hard.
- `bun run puzzle:stats -- --from 2026-12-18 --days 30` prints per-day stats.

## Server boundary

`src/server/daily.ts`: `getDailyBoardFn` (board + target, no ratings) → `checkGuessFn` (one trio's average, direction, optional hint flags) → `revealDailyFn` (all ratings; only after replaying the client's guesses confirms the game is over).
