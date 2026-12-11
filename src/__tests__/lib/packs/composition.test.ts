import { describe, expect, it } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import type { Rarity } from "@/lib/packs/composition";
import { checkPackComposition } from "@/lib/packs/composition";

/**
 * Pure composition-validator tests.
 *
 * The rules under test come from `EconomyConfig.packComposition`;
 * fixtures below use a concrete rule object rather than importing
 * the defaults so the tests still pass if we ever tune the thresholds
 * in config — what's being validated is the validator, not the
 * current production values.
 */

const RULES = {
  minBooks: 10,
  minUncommonOrAbove: 3,
  minRareOrAbove: 1,
} as const;

/** Helper: build a rarity array of a given length, padding with `common`. */
function rarities(mix: ReadonlyArray<Rarity>, padTo = 0): Array<Rarity> {
  const out = [...mix];
  while (out.length < padTo) out.push("common");
  return out;
}

const ALL: ReadonlyArray<Rarity> = [
  "common",
  "uncommon",
  "rare",
  "foil",
  "legendary",
];

describe("checkPackComposition", () => {
  it("passes on a minimal legal pack (exactly at every threshold)", () => {
    // 10 books, 3 uncommon+, 1 rare+ — all thresholds met at equality.
    const result = checkPackComposition(
      rarities(["rare", "uncommon", "uncommon"], 10),
      RULES,
    );
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.counts).toEqual({
      total: 10,
      uncommonOrAbove: 3,
      rareOrAbove: 1,
    });
  });

  propTest(
    "checkPackComposition flags exactly the unmet thresholds, with have/need",
    property(
      gen.array(gen.constantFrom(...ALL), { maxLength: 12 }),
      gen.record({
        minBooks: gen.int({ min: 0, max: 12 }),
        minUncommonOrAbove: gen.int({ min: 0, max: 5 }),
        minRareOrAbove: gen.int({ min: 0, max: 5 }),
      }),
      (mix, rules, cx) => {
        const result = checkPackComposition(mix, rules);
        const { total, uncommonOrAbove, rareOrAbove } = result.counts;
        cx.collect(result.ok ? "ok" : `${result.errors.length}-errors`);

        // Thresholds are cumulative: X-or-above.
        expect(total, "total").toBe(mix.length);
        expect(uncommonOrAbove, "uncommon-or-above").toBe(
          mix.filter((r) => r !== "common").length,
        );
        expect(rareOrAbove, "rare-or-above").toBe(
          mix.filter((r) => r !== "common" && r !== "uncommon").length,
        );

        const expected = [
          { code: "too_few_books", have: total, need: rules.minBooks },
          {
            code: "too_few_uncommon_or_above",
            have: uncommonOrAbove,
            need: rules.minUncommonOrAbove,
          },
          {
            code: "too_few_rare_or_above",
            have: rareOrAbove,
            need: rules.minRareOrAbove,
          },
        ].filter((e) => e.have < e.need);
        expect(
          result.errors.map(({ code, have, need }) => ({ code, have, need })),
          "errors-are-the-unmet-thresholds",
        ).toEqual(expected);
        expect(result.ok, "ok-iff-no-errors").toBe(expected.length === 0);
      },
    ),
  );
});
