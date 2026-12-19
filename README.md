# Tome

> A card game for readers. A daily book puzzle up front; underneath, Ex
> Libris: every book you read becomes your own numbered card.

- **Daily puzzle** (`/`, the home page; no account needed): seven game types rotate
  through the week on the same 15-book board. Rating modes ask you to find a
  trio by Hardcover's community ratings; word modes have you name an author
  or title letter by letter. See [docs/daily-puzzle.md](./docs/daily-puzzle.md).
- **Ex Libris** (`/binder`): cards are proofs (unread) → reading → bound
  (read), with a bookplate: reader number, date, and a finish from your own
  rating. Packs are earned (one a day, one for finishing the puzzle, a First
  Edition after importing from Hardcover). See
  [docs/ex-libris-spec.md](./docs/ex-libris-spec.md).
- **Hardcover** is the only data source and the only import path. Fetches run
  inside the Worker, where the token lives.

## Stack

TanStack Start (React 19, Router, server functions) · Cloudflare Workers + D1
(SQLite) via Drizzle · Better Auth (Google) · Tailwind v4 + Motion · Vitest,
`@cloudflare/vitest-pool-workers`, MSW and tear (property + model tests).

## Local setup

```bash
bun install
cp .dev.vars.example .dev.vars     # BETTER_AUTH_SECRET, GOOGLE_*; set ADMIN_EMAILS to your test email
bun run db:migrate:local           # create the local D1 (one migration)
bun run db:seed-local              # load the Hardcover fixture catalog into the LOCAL D1
bun run dev                        # http://localhost:3000
```

There is no Hardcover token locally, by design: the reseed (`/admin`) and the
import (`/welcome`, username `demo-reader`) fall back to the committed
fixtures in `fixtures/`. That fallback is compiled out of production builds.

## Commands

```bash
bun run dev             # dev server (real local D1 via the Cloudflare Vite plugin)
bun run ci              # everything CI runs: format, lint, types, tests, model test, build
bun run test            # unit suite, then the real-D1 integration suite
bun run test:model      # tear model test: packs and reader numbers under concurrency
bun run puzzle:stats    # generator stats per mode, from the fixture pool
bun run db:generate     # create a migration from schema changes
bun run db:migrate:local
bun run db:seed-local   # local only; there is no remote seed script
```

## Data

Schema: [`src/db/schema.ts`](./src/db/schema.ts), a single migration
`drizzle/0000_ex_libris_init.sql` (history was squashed when the database was
reset for Ex Libris; see [docs/launch-runbook.md](./docs/launch-runbook.md)).

| Table | What |
|---|---|
| `books` | The catalog, keyed by Hardcover id. Genre + moods from community tags, rating/readers for the puzzle, readership rarity, `in_pool` |
| `cards` | A user's copy of a book: state, source, reader number, dates, rating |
| `book_readers` | Per-book counter behind reader numbers |
| `packs` | Earned packs, one per (user, kind, day); rolled server-side on open |
| `daily_puzzles` | Each Tome day's generated puzzle, frozen on first request |
| `daily_plays` | Signed-in completions (the puzzle-pack grant) |
| `users`, `sessions`, `accounts`, `verifications` | Better Auth |

Production catalog: sign in as an admin (`ADMIN_EMAILS`) and use **/admin →
Reseed catalog**, which pages the Hardcover API inside the Worker. Admins also
get **/admin/demo** to reset their own state and replay any day or mode.

D1 notes that shape the code: no interactive transactions (use `db.batch`),
max 100 bound parameters per statement, and raw SQL goes through
`db.$client.prepare` (drizzle can't batch raw `sql` statements).

## Tests

| | runtime | covers |
|---|---|---|
| `test:unit` | node / jsdom | pure logic (puzzle generators, mapper, import plan), components, Hardcover client via MSW, admin/demo access (401/403 on every endpoint) |
| `test:integration` | workerd + real D1 | card transitions, reader numbers, packs, catalog reseed, daily store, import |
| `test:model` | tear over bun:sqlite D1 | concurrent pack claims/opens and binds |

## Auth

Better Auth mounts at `/api/auth/*`. The Worker entry (`src/server.ts`) pre-dispatches those paths to Better Auth's handler before falling through to the TanStack Start stream handler. Sessions are cookie-based (no client-side token storage).

Google OAuth redirect URIs (set in Google Cloud Console):

- `http://localhost:3000/api/auth/callback/google` (vite dev)
- `http://localhost:8787/api/auth/callback/google` (`wrangler dev`)
- `https://<prod-domain>/api/auth/callback/google`

`BETTER_AUTH_URL` must match the origin you're actually serving from — it's used to build the Google redirect URL. It lives in `wrangler.jsonc`'s `vars` (dev default `http://localhost:3000`, production `https://tome.blaze.red`), not in Worker secrets: it's the site's own address, not a credential. Production also sets `BETTER_AUTH_EXTRA_HOSTS=tome.blazewalker59.workers.dev` so the legacy workers.dev address can still complete sign-in on itself (see `src/lib/auth/base-url.ts`); both callback URLs are registered in Google Cloud Console. `trustedOrigins` in `src/lib/auth/server.ts` whitelists the two localhost ports so dev works on either.

## Deploy to Cloudflare Workers

First time:

```bash
bunx wrangler login
bunx wrangler secret put BETTER_AUTH_SECRET --name tome   # openssl rand -base64 32
bunx wrangler secret put GOOGLE_CLIENT_ID --name tome
bunx wrangler secret put GOOGLE_CLIENT_SECRET --name tome
bunx wrangler secret put HARDCOVER_API_TOKEN --name tome
bunx wrangler secret put ADMIN_EMAILS --name tome
bun run ship                                              # ci + deploy
```

There is no `DATABASE_URL`. The database is the `DB` binding declared in
[`wrangler.jsonc`](./wrangler.jsonc), which is also the single source of truth
for dev, build, and deploy.

All runtime secrets live in Worker secrets, not in the `vars` block of `wrangler.json`. No `VITE_*` public env vars are baked into the client bundle — Better Auth's client discovers its base URL from `window.location.origin` at runtime, so the same bundle works across dev/preview/prod.

| Variable               | Where it's used | How it's set |
| ---------------------- | --------------- | ------------ |
| `BETTER_AUTH_SECRET`   | Server (Worker) | `wrangler secret put` (prod) / `.dev.vars` (dev) |
| `BETTER_AUTH_URL`      | Server (Worker) | plain `vars` in `wrangler.jsonc` — not a secret |
| `GOOGLE_CLIENT_ID`     | Server (Worker) | `wrangler secret put` (prod) / `.dev.vars` (dev) |
| `GOOGLE_CLIENT_SECRET` | Server (Worker) | `wrangler secret put` (prod) / `.dev.vars` (dev) |
| `HARDCOVER_API_TOKEN`  | Server (Worker) | `wrangler secret put` (prod only; local dev uses `fixtures/`) |
| `ADMIN_EMAILS`         | Server (Worker) | `wrangler secret put` (prod) / `.dev.vars` (dev) |

### CI deploys

[`.github/workflows/ci.yml`](./.github/workflows/ci.yml) runs on every PR and
on pushes to `main`:

```
PR:        checks ─┐
           test   ─┴─ gate only

push main: checks(+artifact) ─┬─ migrate ─ deploy
           test              ─┘
```

`checks` folds lint, typecheck, and build into one job; `test` shards 3 ways
(the runners, not the suite, are the bottleneck). `migrate` applies pending D1
migrations **before** `deploy`, so new code never meets an old schema — and a
failed migration blocks the deploy rather than half-landing it. `deploy`
downloads the `dist/` artifact from `checks` instead of rebuilding, so the
bytes that passed the gate are the bytes that ship.

Required repo secrets:

- `CLOUDFLARE_API_TOKEN` — Workers + D1 edit permission
- `CLOUDFLARE_ACCOUNT_ID` — from Cloudflare dashboard sidebar

No build-time public env vars are needed — the client bundle has no embedded auth/DB config.

## Project layout

```
src/
├── db/                 # Drizzle schema + D1 client
├── lib/
│   ├── catalog/        # Hardcover → book rows, pool, rarity, catalog store
│   ├── puzzle/         # schedule, rating-mode and word-mode generators, play rules, store
│   ├── cards/          # card view model, transitions + reader numbers, pulls, import plan
│   ├── packs/          # pack grants/opens (+ booster gradients)
│   └── auth/           # Better Auth server/client/session helpers
├── server/             # server functions (thin) → server/impl/* (logic, server-only)
├── routes/             # / (Play: the daily), /packs, /binder, /card/$id, /welcome, /admin, /admin/demo, /sign-in
├── components/         # Card, PackRip, Booster, daily/*, chrome
└── __tests__/          # unit, integration, model tests
fixtures/               # Hardcover-shaped catalog + library for local dev and tests
```
