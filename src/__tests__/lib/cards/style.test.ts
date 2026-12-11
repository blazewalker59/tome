import { describe, expect, it } from "vitest";
import { CARD_RARITIES } from "@/db/schema";
import {
  RARITIES_DESC,
  RARITY_STYLES,
  formatGenre,
  genreCode,
  isUncuratedGenre,
  joinMeta,
} from "@/lib/cards/style";

describe("RARITY_STYLES", () => {
  it("covers every stored rarity — the presentation layer adds no tiers", () => {
    expect(Object.keys(RARITY_STYLES).sort()).toEqual(
      [...CARD_RARITIES].sort(),
    );
    expect([...RARITIES_DESC].sort()).toEqual([...CARD_RARITIES].sort());
  });

  it("presents foil as Holo Foil and legendary as Mythic", () => {
    expect(RARITY_STYLES.foil.label).toBe("Holo Foil");
    expect(RARITY_STYLES.legendary.label).toBe("Mythic");
    expect(RARITY_STYLES.common.label).toBe("Common");
  });

  it("orders RARITIES_DESC rarest first", () => {
    expect(RARITIES_DESC).toEqual([
      "legendary",
      "foil",
      "rare",
      "uncommon",
      "common",
    ]);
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
