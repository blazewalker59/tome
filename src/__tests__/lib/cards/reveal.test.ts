import { describe, expect, it } from "vitest";
import type { Rarity } from "@/lib/cards/types";
import { duplicateFlags, pullCallout, revealOrder } from "@/lib/cards/reveal";

const r = (...rs: Array<Rarity>) => rs.map((rarity) => ({ rarity }));

describe("revealOrder", () => {
  it("reveals most common first and the rarest last", () => {
    const items = r("legendary", "common", "rare", "uncommon", "foil");
    expect(revealOrder(items).map((i) => items[i]!.rarity)).toEqual([
      "common",
      "uncommon",
      "rare",
      "foil",
      "legendary",
    ]);
  });

  it("is stable within a tier, preserving pull order", () => {
    expect(revealOrder(r("rare", "common", "rare", "common"))).toEqual([
      1, 3, 0, 2,
    ]);
  });

  it("returns every index exactly once", () => {
    const order = revealOrder(
      r("foil", "foil", "common", "legendary", "uncommon"),
    );
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("duplicateFlags", () => {
  it("flags books owned before the rip", () => {
    expect(duplicateFlags(["a", "b"], new Set(["b"]))).toEqual([false, true]);
  });

  it("flags a repeat within the same rip, but not its first appearance", () => {
    expect(duplicateFlags(["a", "a", "c", "a"], new Set())).toEqual([
      false,
      true,
      false,
      true,
    ]);
  });

  it("agrees with applyRip's count of duplicates", async () => {
    const { applyRip } = await import("@/lib/cards/pull");
    const pulls = ["x", "y", "x", "z", "y"].map((bookId) => ({
      bookId,
      rarity: "common" as const,
    }));
    const owned = new Set(["z"]);
    const outcome = applyRip({ pulls, ownedBookIds: owned, shardsPerDupe: 5 });
    const flags = duplicateFlags(
      pulls.map((p) => p.bookId),
      owned,
    );
    expect(flags.filter(Boolean)).toHaveLength(outcome.duplicates.length);
  });
});

describe("pullCallout", () => {
  it("only rare-or-better earns a moment", () => {
    expect(pullCallout("common")).toBeNull();
    expect(pullCallout("uncommon")).toBeNull();
    expect(pullCallout("rare")).toBe("rare");
    expect(pullCallout("foil")).toBe("holo");
    expect(pullCallout("legendary")).toBe("mythic");
  });
});
