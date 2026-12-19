import { describe, expect, it } from "vitest";
import { FINISHES } from "@/db/schema";
import { FINISHES_DESC } from "@/lib/cards/finish";
import {
  FINISH_STYLES,
  finishOf,
  formatGenre,
  genreCode,
  isUncuratedGenre,
  joinMeta,
} from "@/lib/cards/style";

describe("FINISH_STYLES", () => {
  it("covers every stored finish: the presentation layer adds no tiers", () => {
    expect(Object.keys(FINISH_STYLES).sort()).toEqual([...FINISHES].sort());
    expect([...FINISHES_DESC].sort()).toEqual([...FINISHES].sort());
  });

  it("labels and orders finishes rarest first", () => {
    expect(FINISHES_DESC).toEqual(["mythic", "holo", "foil", "standard"]);
    expect(FINISH_STYLES.mythic.label).toBe("Mythic");
    expect(FINISH_STYLES.standard.label).toBe("Standard");
  });

  it("an unowned card shows as a Standard print", () => {
    expect(finishOf({})).toBe("standard");
    expect(finishOf({ plate: { finish: "holo" } })).toBe("holo");
  });
});

describe("genreCode / formatGenre", () => {
  it("maps known genres to stable three-letter codes", () => {
    expect(genreCode("science-fiction")).toBe("SCI");
    expect(genreCode("literary-fiction")).toBe("LIT");
    expect(genreCode("fantasy")).toBe("FAN");
  });
  it("derives a code for unknown genres and handles empty input", () => {
    expect(genreCode("cozy-mystery")).toBe("COZ");
    expect(genreCode("x")).toBe("XXX");
    expect(genreCode("")).toBe("TOM");
  });
  it("never prints the ingest sentinel genre", () => {
    for (const g of ["unknown", "Unknown", " UNKNOWN ", ""]) {
      expect(isUncuratedGenre(g)).toBe(true);
      expect(formatGenre(g)).toBe("");
      expect(genreCode(g)).toBe("TOM");
    }
    expect(isUncuratedGenre("fantasy")).toBe(false);
  });
  it("joinMeta skips empty fragments", () => {
    expect(joinMeta("", 2010)).toBe("2010");
    expect(joinMeta("Fantasy", null, "FAN")).toBe("Fantasy · FAN");
    expect(joinMeta("", undefined, false)).toBe("");
  });
  it("title-cases genres", () => {
    expect(formatGenre("science-fiction")).toBe("Science Fiction");
    expect(formatGenre("ya")).toBe("YA");
  });
});
