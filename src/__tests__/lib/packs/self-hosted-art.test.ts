import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Pack art referenced by data migrations must ship as a static asset, and
 * must be served with a long-lived immutable cache (filenames are hashed).
 */
const ROOT = join(__dirname, "../../../..");

describe("self-hosted pack art", () => {
  const sql = readdirSync(join(ROOT, "drizzle"))
    .filter((f) => f.endsWith(".sql"))
    .map((f) => readFileSync(join(ROOT, "drizzle", f), "utf8"))
    .join("\n");
  const urls = [...sql.matchAll(/'(\/packs\/[^']+)'/g)].map((m) => m[1]!);

  it("every /packs/ URL written by a migration exists in public/", () => {
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls)
      expect(existsSync(join(ROOT, "public", u)), u).toBe(true);
  });

  it("pack art files are content-hashed webp", () => {
    for (const f of readdirSync(join(ROOT, "public/packs")))
      expect(f).toMatch(/^[a-z0-9-]+\.[0-9a-f]{8}\.webp$/);
  });

  it("is served with an immutable cache header", () => {
    const headers = readFileSync(join(ROOT, "public/_headers"), "utf8");
    expect(headers).toMatch(
      /\/packs\/\*\s*\n\s+Cache-Control: public, max-age=31536000, immutable/,
    );
  });
});
