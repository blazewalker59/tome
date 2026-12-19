import { describe, expect, it } from "vitest";
import library from "../../../../fixtures/hardcover-library.json";
import type { HardcoverUserBook } from "@/lib/catalog/hardcover-map";
import { finishFor } from "@/lib/cards/book-to-card";
import {
  FIRST_EDITION_SIZE,
  pickFirstEdition,
  planImport,
} from "@/lib/cards/import";

function ub(
  id: number,
  status: number,
  over: Partial<HardcoverUserBook> = {},
): HardcoverUserBook {
  return {
    status_id: status,
    rating: null,
    book: {
      id,
      title: `Book ${id}`,
      cached_image: { url: `https://assets.hardcover.app/${id}.jpg` },
      cached_contributors: [{ author: { name: "Someone" } }],
      users_read_count: id * 10,
      rating: 4,
      ratings_count: 200,
    },
    ...over,
  };
}

describe("planImport", () => {
  it("maps Read → bound (pre-Tome), Reading → reading, Want → proof", () => {
    const plan = planImport(
      [
        ub(1, 3, {
          rating: 4.5,
          user_book_reads: [{ finished_at: "2024-05-02" }],
        }),
        ub(2, 2, { user_book_reads: [{ started_at: "2026-12-01" }] }),
        ub(3, 1),
      ],
      "reader",
    );
    expect(plan.cards).toEqual([
      expect.objectContaining({
        bookId: 1,
        state: "bound",
        preTome: true,
        rating: 4.5,
        source: "import",
        sourceRef: "reader",
      }),
      expect.objectContaining({ bookId: 2, state: "reading" }),
      expect.objectContaining({ bookId: 3, state: "proof", rating: null }),
    ]);
    expect(plan.cards[0]!.boundAt?.toISOString().slice(0, 10)).toBe(
      "2024-05-02",
    );
  });

  it("falls back to last_read_date, then undated", () => {
    const plan = planImport(
      [ub(1, 3, { last_read_date: "2019-01-20" }), ub(2, 3)],
      "r",
    );
    expect(plan.cards[0]!.boundAt?.getUTCFullYear()).toBe(2019);
    expect(plan.cards[1]!.boundAt).toBeNull();
  });

  it("keeps the furthest state when a work appears twice, and skips junk", () => {
    const plan = planImport(
      [ub(1, 1), ub(1, 3), { status_id: 3, book: null }, ub(2, 5)],
      "r",
    );
    expect(plan.cards).toHaveLength(1);
    expect(plan.cards[0]!.state).toBe("bound");
    expect(plan.skipped).toBe(2);
  });

  it("rounds Hardcover ratings to half stars", () => {
    expect(
      planImport([ub(1, 3, { rating: "3.8" })], "r").cards[0]!.rating,
    ).toBe(4);
  });
});

describe("pickFirstEdition", () => {
  it("picks the reader's five rarest read books", () => {
    const plan = planImport(
      [
        ub(50, 3),
        ub(10, 3),
        ub(70, 3),
        ub(20, 3),
        ub(5, 1),
        ub(30, 3),
        ub(40, 3),
        ub(60, 2),
      ],
      "r",
    );
    expect(pickFirstEdition(plan)).toEqual([10, 20, 30, 40, 50]);
  });

  it("works on the committed fixture library", () => {
    const plan = planImport(
      library.user_books as Array<HardcoverUserBook>,
      library.username,
    );
    expect(pickFirstEdition(plan)).toHaveLength(FIRST_EDITION_SIZE);
  });
});

describe("finish from rating", () => {
  it("5★ holo, 4★ gilt, otherwise plain", () => {
    expect([5, 4.5, 4, 3.5, null].map(finishFor)).toEqual([
      "holo",
      "gilt",
      "gilt",
      "plain",
      "plain",
    ]);
  });
});
