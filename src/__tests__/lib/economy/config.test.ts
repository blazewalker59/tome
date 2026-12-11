import { describe, expect, it } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";

import type { EconomyConfig } from "@/lib/economy/config";
import { DEFAULTS, _internals } from "@/lib/economy/config";

/**
 * `mergeWithDefaults` is the translation layer between a stored (possibly
 * partial, possibly stale) `economy_config` row and the config every server
 * function reads. getEconomy's db read, cache and missing-row fallback run
 * against a real D1 in integration/economy-config.test.ts.
 */

const amount = gen.option(gen.int({ min: 0, max: 10 }), { nil: undefined });

/** A stored row with any subset of keys present, values 0..10. */
const partialGen = gen
  .record({
    welcomeGrant: amount,
    packCost: amount,
    shardsPerDupe: amount,
    startShards: amount,
    dailyCap: amount,
    finishShards: amount,
    weeklyCap: amount,
    finishedBookThreshold: amount,
    minBooks: amount,
    minUncommonOrAbove: amount,
    minRareOrAbove: amount,
  })
  .map((v) => ({
    welcomeGrant: v.welcomeGrant,
    packCost: v.packCost,
    dupeRefund: { shardsPerDupe: v.shardsPerDupe },
    transitions: {
      startReading: { shards: v.startShards, dailyCap: v.dailyCap },
      finishReading: { shards: v.finishShards, weeklyCap: v.weeklyCap },
    },
    publishUnlock: { finishedBookThreshold: v.finishedBookThreshold },
    packComposition: {
      minBooks: v.minBooks,
      minUncommonOrAbove: v.minUncommonOrAbove,
      minRareOrAbove: v.minRareOrAbove,
    },
  }));

/** Leaf paths of a config-shaped object, with their values. */
function leaves(o: unknown, prefix = ""): Array<[string, unknown]> {
  if (o === null || typeof o !== "object") return [[prefix, o]];
  return Object.entries(o).flatMap(([k, v]) =>
    leaves(v, prefix ? `${prefix}.${k}` : k),
  );
}

describe("mergeWithDefaults", () => {
  propTest(
    "every key is present, stored values win, missing ones fall back, all are non-negative integers",
    property(partialGen, (raw, cx) => {
      const stored = new Map(leaves(raw));
      const present = [...stored.values()].filter((v) => v !== undefined);
      cx.collect(
        present.length === 0
          ? "empty-row"
          : present.length === stored.size
            ? "full-row"
            : "partial-row",
      );
      const merged = _internals.mergeWithDefaults(
        raw as Partial<EconomyConfig>,
      );
      const mergedLeaves = leaves(merged);
      expect(
        mergedLeaves.map(([k]) => k).sort(),
        "same-keys-as-defaults",
      ).toEqual(
        leaves(DEFAULTS)
          .map(([k]) => k)
          .sort(),
      );
      const defaults = new Map(leaves(DEFAULTS));
      for (const [key, value] of mergedLeaves) {
        expect(value, `value:${key}`).toBe(
          stored.get(key) ?? defaults.get(key),
        );
        expect(Number.isInteger(value), "integer").toBe(true);
        expect(value as number, "non-negative").toBeGreaterThanOrEqual(0);
      }
    }),
  );

  it("never mutates the DEFAULTS object", () => {
    const snapshot = structuredClone(DEFAULTS);
    _internals.mergeWithDefaults({ packCost: 1 });
    expect(DEFAULTS).toEqual(snapshot);
  });
});
