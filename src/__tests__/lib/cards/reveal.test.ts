import { describe, expect, it } from "vitest";
import type { Finish } from "@/lib/cards/types";
import { pullCallout, revealOrder } from "@/lib/cards/reveal";

const r = (...fs: Array<Finish>) => fs.map((finish) => ({ finish }));

describe("revealOrder", () => {
  it("reveals Standard first and the best finish last", () => {
    const items = r("mythic", "standard", "foil", "standard", "holo");
    expect(revealOrder(items).map((i) => items[i]!.finish)).toEqual([
      "standard",
      "standard",
      "foil",
      "holo",
      "mythic",
    ]);
  });

  it("is stable within a finish, preserving pull order", () => {
    expect(revealOrder(r("foil", "standard", "foil", "standard"))).toEqual([
      1, 3, 0, 2,
    ]);
  });

  it("returns every index exactly once", () => {
    const order = revealOrder(r("holo", "holo", "standard", "mythic", "foil"));
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("pullCallout", () => {
  it("Holo and Mythic earn a headline; Foil just shines", () => {
    expect(pullCallout("standard")).toBeNull();
    expect(pullCallout("foil")).toBeNull();
    expect(pullCallout("holo")).toBe("holo");
    expect(pullCallout("mythic")).toBe("mythic");
  });
});
