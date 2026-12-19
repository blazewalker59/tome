import { describe, expect, it } from "vitest";
import type { Finish } from "@/lib/cards/finish";
import {
  BASE_ODDS,
  FINISH_RANK,
  HIT_ODDS,
  PACK_SIZE,
  applyDuplicate,
  edgeFor,
  packOdds,
  rollFinish,
} from "@/lib/cards/finish";
import { UNOWNED_WEIGHT, pickBooks, rollPack } from "@/lib/cards/pull";
import { mulberry32 } from "@/lib/puzzle/rng";

const SET = Array.from({ length: 70 }, (_, i) => 1000 + i);

describe("odds tables", () => {
  it("each table sums to 1", () => {
    const sum = (t: Partial<Record<Finish, number>>) =>
      Object.values(t).reduce((s, x) => s + (x ?? 0), 0);
    expect(sum(BASE_ODDS)).toBeCloseTo(1, 10);
    expect(sum(HIT_ODDS)).toBeCloseTo(1, 10);
  });

  it("published odds: always a Foil+, about 1 Mythic per 7 packs", () => {
    const o = packOdds();
    expect(o.atLeastOne.foil).toBe(1);
    expect(o.mythicsPerPack).toBeCloseTo(0.14, 10);
    expect(o.oneMythicIn).toBe(7);
    expect(o.atLeastOne.mythic).toBeCloseTo(1 - 0.98 ** 4 * 0.94, 10);
    expect(o.atLeastOne.holo).toBeCloseTo(1 - 0.9 ** 4 * 0.7, 10);
    expect(o.perCard).toEqual(BASE_ODDS);
  });

  it("reward floors raise the hit", () => {
    expect(packOdds("holo").hit.holo + packOdds("holo").hit.mythic).toBe(1);
    expect(packOdds("mythic").atLeastOne.mythic).toBe(1);
  });

  it("rollFinish matches its table over many rolls", () => {
    const rng = mulberry32(7);
    const n = 200_000;
    const seen: Record<Finish, number> = {
      standard: 0,
      foil: 0,
      holo: 0,
      mythic: 0,
    };
    for (let i = 0; i < n; i++) seen[rollFinish(rng, BASE_ODDS)]++;
    for (const f of Object.keys(BASE_ODDS) as Array<Finish>)
      expect(seen[f] / n).toBeCloseTo(BASE_ODDS[f], 2);
  });
});

describe("rollPack: simulated over many packs", () => {
  const rng = mulberry32(42);
  const packs = Array.from({ length: 20_000 }, () =>
    rollPack({ bookIds: SET, owned: new Set(), rng }),
  );

  it("5 different books, all from the set", () => {
    for (const p of packs.slice(0, 2000)) {
      expect(p).toHaveLength(PACK_SIZE);
      expect(new Set(p.map((x) => x.bookId)).size).toBe(PACK_SIZE);
      for (const x of p) expect(SET).toContain(x.bookId);
    }
  });

  it("every single pack has at least one Foil or better", () => {
    expect(packs.every((p) => p.some((x) => FINISH_RANK[x.finish] >= 1))).toBe(
      true,
    );
  });

  it("Mythics arrive at the published rate (~0.14 per pack)", () => {
    const mythics = packs.reduce(
      (s, p) => s + p.filter((x) => x.finish === "mythic").length,
      0,
    );
    expect(mythics / packs.length).toBeCloseTo(packOdds().mythicsPerPack, 1);
    const withMythic = packs.filter((p) =>
      p.some((x) => x.finish === "mythic"),
    ).length;
    expect(withMythic / packs.length).toBeCloseTo(
      packOdds().atLeastOne.mythic,
      1,
    );
  });

  it("is deterministic for a seed", () => {
    const a = rollPack({ bookIds: SET, owned: new Set(), rng: mulberry32(9) });
    const b = rollPack({ bookIds: SET, owned: new Set(), rng: mulberry32(9) });
    expect(a).toEqual(b);
  });

  it("a mythic-floor reward pack always has a Mythic", () => {
    const r = mulberry32(3);
    for (let i = 0; i < 500; i++)
      expect(
        rollPack({
          bookIds: SET,
          owned: new Set(),
          rng: r,
          floor: "mythic",
        }).some((x) => x.finish === "mythic"),
      ).toBe(true);
  });

  it("a small set yields as many as it has", () => {
    expect(
      rollPack({ bookIds: [1, 2], owned: new Set(), rng: mulberry32(1) }),
    ).toHaveLength(2);
  });
});

describe("pickBooks favours books you don't own", () => {
  it(`unowned books are ${UNOWNED_WEIGHT}x as likely`, () => {
    const ids = Array.from({ length: 10 }, (_, i) => i + 1);
    const owned = new Set([1, 2, 3, 4, 5]);
    const rng = mulberry32(11);
    let unowned = 0;
    const n = 40_000;
    for (let i = 0; i < n; i++)
      if (!owned.has(pickBooks(ids, owned, rng, 1)[0]!)) unowned++;
    // 5 × 3 / (5 × 3 + 5 × 1) = 0.75
    expect(unowned / n).toBeCloseTo(0.75, 2);
  });
});

describe("duplicates: your copy only gets better", () => {
  it("a better finish replaces yours", () => {
    expect(applyDuplicate({ finish: "standard", polish: 2 }, "holo")).toEqual({
      finish: "holo",
      polish: 0,
      outcome: "upgraded",
    });
  });

  it("an equal or worse pull adds polish", () => {
    expect(applyDuplicate({ finish: "foil", polish: 0 }, "standard")).toEqual({
      finish: "foil",
      polish: 1,
      outcome: "polished",
    });
  });

  it("3 polish raises a tier and resets", () => {
    expect(
      applyDuplicate({ finish: "standard", polish: 2 }, "standard"),
    ).toEqual({
      finish: "foil",
      polish: 0,
      outcome: "upgraded",
    });
    expect(applyDuplicate({ finish: "foil", polish: 2 }, "foil")).toEqual({
      finish: "holo",
      polish: 0,
      outcome: "upgraded",
    });
  });

  it("polish never makes a Mythic; Holo and Mythic copies are kept as is", () => {
    expect(applyDuplicate({ finish: "holo", polish: 0 }, "foil").outcome).toBe(
      "kept",
    );
    expect(applyDuplicate({ finish: "mythic", polish: 0 }, "holo")).toEqual({
      finish: "mythic",
      polish: 0,
      outcome: "kept",
    });
    // …but a Mythic pull still upgrades a Holo
    expect(applyDuplicate({ finish: "holo", polish: 0 }, "mythic").finish).toBe(
      "mythic",
    );
  });

  it("simulated: repeated duplicates climb Standard → Foil → Holo and stop", () => {
    let copy = { finish: "standard" as Finish, polish: 0 };
    for (let i = 0; i < 20; i++) copy = applyDuplicate(copy, "standard");
    expect(copy.finish).toBe("holo");
  });
});

describe("edge from your rating", () => {
  it("gilt at 4★, holo at 5★", () => {
    expect(edgeFor(null)).toBe("none");
    expect(edgeFor(3.5)).toBe("none");
    expect(edgeFor(4)).toBe("gilt");
    expect(edgeFor(5)).toBe("holo");
  });
});
