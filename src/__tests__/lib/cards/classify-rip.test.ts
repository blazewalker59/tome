import { describe, expect, it } from "vitest";
import { classifyRip } from "@/lib/cards/classify-rip";

// The general contract (first unowned occurrence is new, everything else is a
// duplicate, order preserved) is a property in pull.test.ts, checked against
// applyRip. This file keeps the one historical regression.
describe("classifyRip", () => {
  it("regression: owned-then-unowned-twice yields 1 new + 2 dupes", () => {
    // Previously the inline logic in recordRipFn would mis-classify
    // this as 0 new + 3 dupes by mixing index spaces between the
    // filtered-new array and the original pull array.
    const out = classifyRip(["b", "a", "a"], new Set(["b"]));
    expect(out.newBookIds).toEqual(["a"]);
    expect(out.duplicateBookIds).toEqual(["b", "a"]);
  });
});
