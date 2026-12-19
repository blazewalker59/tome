# Ex Libris launch runbook (production reset)

One sitting, about 20 minutes. Every destructive step is marked **⚠**.
Production today holds one user (the owner) plus the old catalog; the owner has
authorised deleting all of it. Auth is kept structurally: the owner simply
signs in with Google again afterwards.

Order matters: **back up → wipe → merge (CI migrates + deploys) → sign in →
reseed from Hardcover → verify.** Wiping before the merge is deliberate:
CI's `migrate:remote` applies `0000_ex_libris_init.sql`, which only succeeds on
an empty database. (If the merge happens first, the migrate step fails, the
deploy is blocked, and the old site keeps running, which is a safe failure.
Wipe, then re-run the failed workflow.)

## 0. Preconditions

- PR is green and approved.
- Worker secrets exist (names only): `HARDCOVER_API_TOKEN`, `ADMIN_EMAILS`,
  `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
  (`bunx wrangler secret list --name tome`).
- `ADMIN_EMAILS` contains the owner's Google email (the admin catalog page
  and demo mode depend on it).

## 1. Back up (read-only)

```bash
cd ~/GitHub/tome
D=$(date +%Y-%m-%d-%H%M)
bunx wrangler d1 time-travel info tome-db            # note the bookmark it prints
bunx wrangler d1 export tome-db --remote --output ~/hopper/backups/tome-db-prod-$D-pre-launch.sql
chmod 600 ~/hopper/backups/tome-db-prod-$D-pre-launch.sql
```

The export holds OAuth tokens and session rows: keep it outside the repo,
never commit or share it. A backup taken during the build is at
`~/hopper/backups/tome-db-prod-2026-12-18-pre-ex-libris.sql`
(sha256 `940c16d5…a278e`; Time Travel bookmark at that moment
`00000126-00000000-00005146-962ca53cd587e52a8598b30234f35c25`). Take a fresh
one anyway: the owner may have played since.

## 2. ⚠ Wipe production D1

Drops every table, including `d1_migrations`, so the new single migration
applies from scratch. Child tables first (D1 enforces foreign keys).

```bash
cat > /tmp/tome-wipe.sql <<'SQL'
DROP TABLE IF EXISTS shard_events;
DROP TABLE IF EXISTS shard_balances;
DROP TABLE IF EXISTS economy_config;
DROP TABLE IF EXISTS pack_rips;
DROP TABLE IF EXISTS pack_books;
DROP TABLE IF EXISTS collection_cards;
DROP TABLE IF EXISTS reading_entries;
DROP TABLE IF EXISTS follows;
DROP TABLE IF EXISTS packs;
DROP TABLE IF EXISTS books;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS accounts;
DROP TABLE IF EXISTS verifications;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS d1_migrations;
SQL
bunx wrangler d1 execute tome-db --remote --file /tmp/tome-wipe.sql
bunx wrangler d1 execute tome-db --remote --command "SELECT name FROM sqlite_master WHERE type='table'"
# expect only internal tables (e.g. _cf_KV); nothing from the app
```

The old site errors from here until step 3 finishes (a few minutes).

## 3. Merge → CI migrates and deploys

```bash
gh pr merge <PR> --squash         # or merge in the GitHub UI
gh run watch                      # main: ci → migrate:remote → deploy:dist → /health
```

Then confirm the schema:

```bash
bunx wrangler d1 execute tome-db --remote --command "SELECT name FROM d1_migrations"
# expect: 0000_ex_libris_init.sql
curl -fsS https://tome.blaze.red/health
```

## 4. Sign in

Open https://tome.blaze.red, sign in with Google (creates the owner's user
row; the Google OAuth client and callback URLs are unchanged).

## 5. Seed the catalog from Hardcover (in the Worker)

1. Go to **/admin**. "Source" should read `hardcover`.
2. **Probe (read-only)** fetches one page and writes nothing. Check that
   `fetched` is 100, `mapped` ≈ 100, `withCover` and `withMoods` are high, and
   note `variants` (which query shape Hardcover accepted). If the probe
   errors, stop: copy the error and send it back (see Troubleshooting).
3. **Reseed catalog**: 20 pages × 100 of the most-read books with ≥50
   ratings, then "Finalized: N in pool of M books" with rarity and genre
   counts. Expect a pool of roughly 1,500–1,900 books.

## 6. Verify

- **/daily**: today's mode per the rotation (Mon Highest · Tue Name the
  Author · Wed Closest · Thu Lowest · Fri Name the Title · Sat Exact ·
  Sun Middle). Play it to the end: the reveal, share string, and "+1 Puzzle
  pack" appear.
- **Packs** chip shows 2 (the daily pack plus the puzzle pack). Open one: 5
  unread proofs.
- **/welcome**: import your Hardcover username. Expect read/reading/unread
  counts and a First Edition pack; open it, then check **/binder** (Read is
  grouped by year).
- **/card/…**: Start reading → Finished (rate 5★): holo finish, "Reader #1".
- **/admin/demo**: reset, replay any date/mode, grant packs, redo onboarding.
- Signed out, **/admin/demo** redirects to sign-in, and a `?demo=1` daily URL
  says "Demo mode is admin-only".

## Rollback

Restore the database first, then the code:

```bash
bunx wrangler d1 time-travel restore tome-db --bookmark=<bookmark from step 1>
git revert -m 1 <merge commit> && git push      # CI redeploys the old code
```

After the Time Travel restore, `d1_migrations` again lists the old two
migrations, so the old code's migrate step is a no-op. (Fallback if Time
Travel is unavailable: recreate the tables and load the step-1 export. Load
order matters locally; a remote `d1 execute --file` runs it in one
transaction, where the export's deferred foreign keys work.)

## Troubleshooting

- **Probe/reseed error mentioning a field or type:** Tome's queries try
  fallbacks (ordering by `users_read_count` → `users_count` →
  `ratings_count`; username as `citext!` → `String!`; with/without per-read
  dates), so a remaining error means a schema difference to fix in
  `src/server/hardcover.ts`. The site still works; only the catalog is empty.
- **401 from Hardcover:** the `HARDCOVER_API_TOKEN` secret is expired
  (Hardcover tokens expire; renew it at hardcover.app → Account → API):
  `bunx wrangler secret put HARDCOVER_API_TOKEN --name tome --env production`.
- **Import finds 0 books:** the Hardcover profile/library must be public.
- **/admin says 403:** `ADMIN_EMAILS` lacks the signed-in email.
