import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db/client";
import { HttpError } from "@/lib/auth/session";
import { catalogAdminHandlers } from "@/server/impl/catalog-admin";
import {
  finishDaily,
  playDaily,
  saveDailyBooks,
  viewDaily,
} from "@/server/impl/daily";
import { demoHandlers } from "@/server/impl/demo";

/**
 * Demo mode and catalog admin are for the ADMIN_EMAILS allowlist only, and
 * that's enforced on the server. Every endpoint is called here as an
 * anonymous visitor (401) and as a signed-in non-admin (403). The database
 * handle is a deliberately empty object: if any endpoint touched it before
 * checking the caller, the test would fail with a TypeError instead.
 */

const getSession = vi.fn();
const setResponseStatus = vi.fn();
vi.mock("@/lib/auth/server", () => ({
  getAuth: () => Promise.resolve({ api: { getSession } }),
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => ({ headers: new Headers() }),
  setResponseStatus: (...a: Array<unknown>) => setResponseStatus(...a),
}));

const noDb = {} as Database;
const demo = { date: "2026-12-25", mode: "author" as const, salt: "t" };

const ENDPOINTS: Record<string, () => Promise<unknown>> = {
  "demo.state": () => demoHandlers.state(noDb),
  "demo.reset": () => demoHandlers.reset(noDb),
  "demo.grantPack": () => demoHandlers.grantPack(noDb),
  "catalog.stats": () => catalogAdminHandlers.stats(noDb),
  "catalog.probe": () => catalogAdminHandlers.probe(),
  "catalog.reseedPage": () => catalogAdminHandlers.reseedPage(noDb),
  "catalog.finalize": () => catalogAdminHandlers.finalize(noDb),
  "catalog.syncBookDetails": () => catalogAdminHandlers.syncBookDetails(noDb),
  "catalog.qualityReport": () => catalogAdminHandlers.qualityReport(noDb),
  "daily.view(demo)": () => viewDaily(noDb, demo),
  "daily.play(demo)": () => playDaily(noDb, { moves: [], hints: false, demo }),
  "daily.finish(demo)": () =>
    finishDaily(noDb, { moves: [], hints: false, demo }),
  "daily.save(demo)": () => saveDailyBooks(noDb, { readIds: [], demo }),
};

beforeEach(() => {
  process.env.ADMIN_EMAILS = "owner@example.test";
  setResponseStatus.mockReset();
});
afterEach(() => {
  delete process.env.ADMIN_EMAILS;
});

describe.each(Object.entries(ENDPOINTS))("%s", (_name, call) => {
  it("answers 401 to an anonymous caller", async () => {
    getSession.mockResolvedValue(null);
    await expect(call()).rejects.toMatchObject({
      name: "HttpError",
      status: 401,
    });
    expect(setResponseStatus).toHaveBeenCalledWith(401);
  });

  it("answers 403 to a signed-in non-admin", async () => {
    getSession.mockResolvedValue({
      user: { id: "u2", email: "someone@example.test" },
    });
    await expect(call()).rejects.toMatchObject({
      name: "HttpError",
      status: 403,
    });
    expect(setResponseStatus).toHaveBeenCalledWith(403);
  });

  it("lets the admin past the gate (case-insensitive email)", async () => {
    getSession.mockResolvedValue({
      user: { id: "u1", email: "Owner@Example.test" },
    });
    // Past the gate it reaches the (fake) database and fails there: anything
    // but an HttpError proves the caller was let through.
    const outcome = await call().then(
      () => null,
      (e: unknown) => e,
    );
    expect(outcome instanceof HttpError).toBe(false);
  });
});
