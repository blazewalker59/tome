/**
 * Hardcover library import: the only import path. Reads the user's PUBLIC
 * Hardcover shelves by username with the Worker's token, so users never hand
 * Tome a credential.
 */

import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import type { ImportSummary } from "@/lib/cards/import";
import { users } from "@/db/schema";
import { getSessionUser, requireSessionUser } from "@/lib/auth/session";
import { MAX_IMPORT, runImport } from "@/lib/cards/import";
import {
  FIXTURE_USERNAME,
  sourceKind,
  userLibrary,
} from "@/server/catalog-source";
import { HARDCOVER_USERNAME, HardcoverError } from "@/server/hardcover";

export interface ImportResult {
  ok: boolean;
  summary: ImportSummary | null;
  error: string | null;
}

export async function importLibrary(
  db: Database,
  rawUsername: string,
): Promise<ImportResult> {
  const user = await requireSessionUser();
  const username = rawUsername.trim().replace(/^@/, "");
  if (!HARDCOVER_USERNAME.test(username)) {
    return {
      ok: false,
      summary: null,
      error: "That doesn't look like a Hardcover username.",
    };
  }
  try {
    const library = await userLibrary(username, MAX_IMPORT);
    if (library.length === 0) {
      return {
        ok: false,
        summary: null,
        error:
          "No public books found for that username. Check the spelling, and that your Hardcover library is public.",
      };
    }
    return {
      ok: true,
      summary: await runImport(db, user.id, username, library),
      error: null,
    };
  } catch (err) {
    if (err instanceof HardcoverError) {
      return { ok: false, summary: null, error: err.message };
    }
    throw err;
  }
}

export interface OnboardingState {
  signedIn: boolean;
  imported: boolean;
  hardcoverUsername: string | null;
  /** Local dev without a token imports from a fixture user. */
  fixtureUsername: string | null;
}

export async function onboardingState(db: Database): Promise<OnboardingState> {
  const user = await getSessionUser();
  const fixture = (await sourceKind().catch(() => "hardcover")) === "fixture";
  if (!user) {
    return {
      signedIn: false,
      imported: false,
      hardcoverUsername: null,
      fixtureUsername: fixture ? FIXTURE_USERNAME : null,
    };
  }
  const [row] = await db
    .select({ hc: users.hardcoverUsername, at: users.importedAt })
    .from(users)
    .where(eq(users.id, user.id));
  return {
    signedIn: true,
    imported: Boolean(row?.at),
    hardcoverUsername: row?.hc ?? null,
    fixtureUsername: fixture ? FIXTURE_USERNAME : null,
  };
}
