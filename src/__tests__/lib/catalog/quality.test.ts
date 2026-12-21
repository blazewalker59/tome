import { describe, expect, it } from "vitest";
import {
  cleanEditionTitle,
  coverEditionId,
  curate,
  hasNonLatin,
  isSentenceCase,
  looksEnglish,
  looksEnglishTitle,
  looksForeignTitle,
  qualityFlags,
  sharesWords,
  titleCase,
} from "@/lib/catalog/quality";
import { aboutFrom, hookFrom } from "@/lib/catalog/blurb";
import { isPoolEligible } from "@/lib/catalog/hardcover-map";

const EN = (title: string, usersCount = 500, id = 9) => ({
  id,
  title,
  usersCount,
  coverUrl: `https://assets.hardcover.app/edition/${id}/en.jpg`,
});

describe("detectors", () => {
  it("script, case and language", () => {
    expect(hasNonLatin("道德經 (Dao De Jing)")).toBe(true);
    expect(hasNonLatin("Les Misérables — Shōgun’s “Æon”")).toBe(false);
    expect(isSentenceCase("The prologue to the Canterbury tales")).toBe(true);
    expect(isSentenceCase("Atomic habits: An Easy Way")).toBe(true);
    for (const ok of [
      "Much Ado about Nothing",
      "The Wind through the Keyhole",
      "Tess of the d'Urbervilles",
      "Les Misérables",
      "1984",
    ])
      expect(isSentenceCase(ok), ok).toBe(false);
    expect(
      looksEnglish(
        "Der Mittlere Westen der USA, tiefste amerikanische Provinz. Die frühen Jahre. Der menschenscheue Craig wächst auf.",
      ),
    ).toBe(false);
    expect(
      looksEnglish(
        "When the last lighthouse keeper on the island vanishes, his daughter goes looking for him in the storm.",
      ),
    ).toBe(true);
  });

  it("foreign vs English titles", () => {
    for (const t of ["A última festa", "Les Misérables", "Der Fürst des Zorns"])
      expect(looksForeignTitle(t), t).toBe(true);
    for (const t of [
      "The Last Devil to Die",
      "Fear and Loathing in Las Vegas",
      "NOS4A2",
      "Die Trying",
      "Shōgun",
      "La Belle Sauvage",
      "IT",
    ])
      expect(looksForeignTitle(t), t).toBe(false);
    expect(looksEnglishTitle("The Hunting Party")).toBe(true);
    expect(looksEnglishTitle("Untitled")).toBe(false);
    expect(looksEnglishTitle("Shōgun")).toBe(false); // keep the book's own
  });

  it("title case keeps minor words and deliberate capitals", () => {
    expect(titleCase("The prologue to the Canterbury tales")).toBe(
      "The Prologue to the Canterbury Tales",
    );
    expect(titleCase("atomic habits: an easy way to build them")).toBe(
      "Atomic Habits: An Easy Way to Build Them",
    );
    expect(titleCase("the life of McCarthy")).toBe("The Life of McCarthy");
  });

  it("edition titles lose series suffixes; cover URLs name their edition", () => {
    expect(
      cleanEditionTitle("The Way of Kings (The Stormlight Archive, #1)"),
    ).toBe("The Way of Kings");
    expect(
      coverEditionId("https://assets.hardcover.app/edition/8235270/x.jpeg"),
    ).toBe(8235270);
    expect(
      coverEditionId("https://assets.hardcover.app/editions/31/x.jpg"),
    ).toBe(31);
    expect(
      coverEditionId("https://assets.hardcover.app/external_data/5/x.jpeg"),
    ).toBeNull();
  });

  it("flags non-Latin titles/descriptions, odd case, foreign editions", () => {
    expect(
      qualityFlags({
        title: "道德經 (Dao De Jing / Tao Te Ching)",
        description:
          "The Dao De Jing (traditional Chinese: 道德經) is a classic text of Taoism and one of the foundational texts.",
        coverUrl: "x",
        foreignEdition: true,
      }),
    ).toEqual(["non-latin-title", "non-latin-description", "foreign-edition"]);
    expect(
      qualityFlags({
        title: "Into the Water",
        description:
          "Julia, ich bin’s. Du musst mich anrufen. Bitte, Julia. Es ist wichtig. In den letzten Tagen vor ihrem Tod rief Nel ihre Schwester an.",
        coverUrl: null,
      }),
    ).toEqual(["non-english-description", "no-cover"]);
  });
});

describe("curate: the English edition fixes the record", () => {
  it("replaces an original-script title and its foreign cover", () => {
    const fix = curate(
      {
        title: "道德經 (Dao De Jing / Tao Te Ching)",
        coverUrl: "https://assets.hardcover.app/edition/77/tr.jpg",
      },
      EN("Tao Te Ching"),
      { language: "Turkish", usersCount: 2 },
    );
    expect(fix.title).toBe("Tao Te Ching");
    expect(fix.coverUrl).toBe("https://assets.hardcover.app/edition/9/en.jpg");
  });

  it("replaces a translated title (no shared words) but not a regional English one", () => {
    expect(
      curate(
        { title: "A última festa", coverUrl: null },
        EN("The Hunting Party"),
        null,
      ).title,
    ).toBe("The Hunting Party");
    // UK vs US title: same book, both English, share words → keep.
    const hp = curate(
      {
        title: "Harry Potter and the Philosopher's Stone",
        coverUrl: "https://assets.hardcover.app/edition/1/uk.jpg",
      },
      EN("Harry Potter and the Sorcerer's Stone"),
      { language: "English", usersCount: 900 },
    );
    expect(hp).toEqual({ reasons: [] });
  });

  it("never trusts a mislabeled or junk 'English' edition", () => {
    for (const bad of [
      "El Libro Del Cementerio",
      "Colmillo Blanco",
      "Der Fürst des Zorns",
      "Untitled",
      "Legacy of Orïsha Collection Set",
      "Le Parfum (Le Livre de Poche) by Suskind, Patrick (1990) Mass Market Paperback",
      "Na Minha Família Todos Mataram Alguém",
    ]) {
      const fix = curate(
        {
          title: "The Graveyard Book",
          coverUrl: "https://assets.hardcover.app/edition/5/es.jpg",
        },
        EN(bad),
        { language: "Spanish", usersCount: 3 },
      );
      expect(fix, bad).toEqual({ reasons: [] });
    }
    // An English title with no shared words is a regional title, not a fix.
    expect(
      curate(
        {
          title: "The Visitor",
          coverUrl: "https://assets.hardcover.app/external_data/1/x.jpg",
        },
        EN("Running Blind"),
        null,
      ),
    ).toEqual({ reasons: [] });
  });

  it("a foreign cover is swapped only for the same work's English edition", () => {
    expect(
      curate(
        {
          title: "A Scanner Darkly",
          coverUrl: "https://assets.hardcover.app/edition/30394702/de.jpeg",
        },
        EN("A Scanner Darkly"),
        { language: "German", usersCount: 4 },
      ).coverUrl,
    ).toBe("https://assets.hardcover.app/edition/9/en.jpg");
  });

  it("swaps an orphan (untagged, ~unread) edition's cover, nothing milder", () => {
    const faust = {
      title: "Faust",
      coverUrl: "https://assets.hardcover.app/edition/77/tr.jpg",
    };
    expect(
      curate(faust, EN("Faust", 400), { language: null, usersCount: 2 })
        .coverUrl,
    ).toBe("https://assets.hardcover.app/edition/9/en.jpg");
    expect(
      curate(faust, EN("Faust", 400), { language: null, usersCount: 120 }),
    ).toEqual({ reasons: [] });
    // A less-read but English (or simply tagged) edition is a real cover.
    expect(
      curate(faust, EN("Faust", 4000), { language: "English", usersCount: 1 }),
    ).toEqual({ reasons: [] });
    expect(
      curate(faust, EN("Faust", 4000), { language: null, usersCount: 9 }),
    ).toEqual({ reasons: [] });
    // Too few English readers to judge by.
    expect(
      curate(faust, EN("Faust", 30), { language: null, usersCount: 0 }),
    ).toEqual({ reasons: [] });
  });

  it("a reviewed foreign cover takes the English edition's", () => {
    const fix = curate(
      {
        id: 428714,
        title: "Faust",
        coverUrl: "https://assets.hardcover.app/edition/28119835/tr.jpeg",
      },
      EN("Faust", 300),
      { language: "English", usersCount: 40 }, // mislabeled
    );
    expect(fix.coverUrl).toBe("https://assets.hardcover.app/edition/9/en.jpg");
    expect(fix.reasons).toEqual([
      "reviewed foreign cover → English edition cover",
    ]);
  });

  it("a pinned cover wins even when the 'English' edition carries the foreign image", () => {
    const tr = "https://assets.hardcover.app/external_data/4551218/tr.jpeg";
    const fix = curate(
      { id: 77208, title: "Tao Te Ching", coverUrl: tr },
      { id: 19097653, title: "Tao Te Ching", usersCount: 374, coverUrl: tr },
      null,
    );
    expect(fix.coverUrl).toMatch(/edition\/30402779\//);
    expect(fix.reasons).toEqual([
      "reviewed foreign cover → pinned English cover",
    ]);
  });

  it("title-cases sloppy records and swaps their unknown-source cover", () => {
    const fix = curate(
      {
        title: "The prologue to the Canterbury tales",
        coverUrl: "https://assets.hardcover.app/external_data/1/pamphlet.jpg",
      },
      EN("The Canterbury Tales"),
      null,
    );
    expect(fix.title).toBe("The Prologue to the Canterbury Tales");
    expect(fix.coverUrl).toBe("https://assets.hardcover.app/edition/9/en.jpg");
  });

  it("leaves a clean English record alone, and ignores obscure editions", () => {
    expect(
      curate(
        {
          title: "Dune",
          coverUrl: "https://assets.hardcover.app/external_data/2/dune.jpg",
        },
        EN("Dune"),
        null,
      ),
    ).toEqual({ reasons: [] });
    // A 3-reader English edition isn't trusted to rename a book.
    expect(
      curate(
        { title: "Quelque Chose", coverUrl: "x" },
        EN("Something Else", 3),
        null,
      ).title,
    ).toBeUndefined();
  });
});

describe("what players see", () => {
  it("descriptions: no foreign-script asides, no foreign-language blurbs", () => {
    expect(
      hookFrom(
        "The Gambler (Russian: Игрокъ, romanized: Igrok) is a short novel by Fyodor Dostoevsky about a young tutor.",
      ),
    ).toBe(
      "The Gambler is a short novel by Fyodor Dostoevsky about a young tutor.",
    );
    expect(
      hookFrom(
        "Cujo (/ˈkjuːdʒoʊ/) is a 1981 horror novel by Stephen King about a rabid dog.",
      ),
    ).toBe("Cujo is a 1981 horror novel by Stephen King about a rabid dog.");
    expect(
      aboutFrom(
        "Der Mittlere Westen der USA, tiefste amerikanische Provinz. Die frühen Jahre. Der menschenscheue Craig wächst in der Enge auf.",
      ),
    ).toBeNull();
  });

  it("a non-Latin title never enters the puzzle pool", () => {
    const row = {
      id: 1,
      slug: null,
      title: "道德經",
      authors: ["Laozi"],
      authorsText: "laozi",
      coverUrl: "x",
      description: null,
      pages: null,
      releaseYear: null,
      genre: "classics",
      moods: [],
      rating: 4,
      ratingsCount: 999,
      readersCount: 999,
    };
    expect(isPoolEligible(row)).toBe(false);
    expect(isPoolEligible({ ...row, title: "Tao Te Ching" })).toBe(true);
  });

  it("shared-words check ignores accents and minor words", () => {
    expect(sharesWords("Les Misérables", "Les Miserables")).toBe(true);
    expect(sharesWords("A última festa", "The Hunting Party")).toBe(false);
  });
});
