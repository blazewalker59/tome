import { describe, expect, it } from "vitest";
import type { Rarity } from "@/lib/cards/types";
import { pullCallout, revealOrder } from "@/lib/cards/reveal";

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

describe("pullCallout", () => {
  it("only rare-or-better earns a moment", () => {
    expect(pullCallout("common")).toBeNull();
    expect(pullCallout("uncommon")).toBeNull();
    expect(pullCallout("rare")).toBe("rare");
    expect(pullCallout("foil")).toBe("holo");
    expect(pullCallout("legendary")).toBe("mythic");
  });
});
