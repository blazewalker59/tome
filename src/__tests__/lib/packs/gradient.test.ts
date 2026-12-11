import { describe, expect, it } from "vitest";
import { packGradient } from "@/lib/packs/gradient";
import { groupPreviewCovers } from "@/lib/packs/preview";

describe("packGradient", () => {
  it("prefers the primary genre tag over the slug", () => {
    expect(packGradient("modern-fantasy-starter", ["sci-fi"])).toEqual(
      packGradient(null, ["sci-fi"]),
    );
  });
  it("falls back to the slug, then to a default pouch", () => {
    expect(packGradient("modern-romance-starter", [])).toEqual(
      packGradient(null, ["romance"]),
    );
    const fallback = packGradient("some-user-pack", ["unheard-of"]);
    expect(fallback.from).toMatch(/^#/);
    expect(fallback.background).toContain(fallback.from);
    expect(fallback.background).toContain(fallback.to);
  });
});

describe("groupPreviewCovers", () => {
  it("keeps the first N distinct covers per pack in the given order", () => {
    const rows = [
      { packId: "a", coverUrl: "1" },
      { packId: "a", coverUrl: null },
      { packId: "a", coverUrl: "2" },
      { packId: "a", coverUrl: "2" },
      { packId: "a", coverUrl: "3" },
      { packId: "a", coverUrl: "4" },
      { packId: "b", coverUrl: "9" },
    ];
    expect(groupPreviewCovers(rows, 3)).toEqual({
      a: ["1", "2", "3"],
      b: ["9"],
    });
  });
});
