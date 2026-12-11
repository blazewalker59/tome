/**
 * Which D1 database a Node-side script writes to.
 *
 * Scripts default to the LOCAL database (the miniflare D1 under
 * `.wrangler/state/`, the one `bun run dev` serves). Production is opt-in:
 * pass `--remote` (alias `--prod`) AND confirm by typing the database name
 * when prompted — or, for a deliberate non-interactive run, add `--yes`.
 *
 * This exists because `db:seed-editor-packs` (and every other script that
 * imported `scripts/_db.ts`) used to talk to the production database
 * unconditionally, with no flag and no prompt — running the README's local
 * setup steps against a filled-in `.env.local` would have written to prod.
 *
 * Pure (no I/O) so the parsing and the confirmation rule are unit-tested.
 */

export type DbTarget = "local" | "remote";

export interface TargetOptions {
  target: DbTarget;
  /** `--yes`: skip the interactive prompt (remote only). */
  assumeYes: boolean;
}

/** What the operator must type to confirm a production write. */
export const REMOTE_CONFIRM_PHRASE = "tome-db";

export function resolveDbTarget(argv: ReadonlyArray<string>): TargetOptions {
  const wantsRemote = argv.includes("--remote") || argv.includes("--prod");
  const wantsLocal = argv.includes("--local");
  if (wantsRemote && wantsLocal) {
    throw new Error(
      "[tome/scripts] Pass either --local or --remote/--prod, not both.",
    );
  }
  return {
    target: wantsRemote ? "remote" : "local",
    assumeYes: argv.includes("--yes"),
  };
}

/** The typed answer must match the database name exactly (trimmed). */
export function isRemoteConfirmed(answer: string | null | undefined): boolean {
  return (answer ?? "").trim() === REMOTE_CONFIRM_PHRASE;
}
