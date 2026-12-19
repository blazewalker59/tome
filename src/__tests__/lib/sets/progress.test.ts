import { describe, expect, it } from "vitest";
import type { Finish } from "@/lib/cards/finish";
import {
  MILESTONE_REWARD,
  completion,
  toNextMilestone,
} from "@/lib/sets/progress";
import { SETS } from "@/lib/sets/definitions";
import { lookFor } from "@/lib/packs/palette";

const ids = Array.from({ length: 60 }, (_, i) => i + 1);
const own = (n: number, f: Finish = "standard") =>
  new Map<number, Finish>(ids.slice(0, n).map((id) => [id, f]));

describe("set completion", () => {
  it("counts owned books of the set, by finish", () => {
    const owned = own(15);
    owned.set(999, "mythic"); // not in this set
    owned.set(1, "holo");
    const c = completion(ids, owned);
    expect(c).toMatchObject({ owned: 15, total: 60, percent: 25 });
    expect(c.byFinish).toEqual({ standard: 14, foil: 0, holo: 1, mythic: 0 });
  });

  it("milestones at 25 / 50 / 75 / 100%", () => {
    expect(completion(ids, own(14)).reached).toEqual([]);
    expect(completion(ids, own(15)).reached).toEqual([25]);
    expect(completion(ids, own(45)).reached).toEqual([25, 50, 75]);
    expect(completion(ids, own(59)).percent).toBe(98);
    expect(completion(ids, own(60)).reached).toEqual([25, 50, 75, 100]);
  });

  it("knows how far the next milestone is", () => {
    expect(toNextMilestone(completion(ids, own(10)))).toEqual({
      milestone: 25,
      books: 5,
    });
    expect(toNextMilestone(completion(ids, own(60)))).toBeNull();
  });

  it("rewards escalate to a guaranteed Mythic", () => {
    expect(MILESTONE_REWARD[25].floor).toBe("foil");
    expect(MILESTONE_REWARD[50].floor).toBe("holo");
    expect(MILESTONE_REWARD[100].floor).toBe("mythic");
  });
});

describe("the starter set definitions", () => {
  it("five sets of 50–80 books, no book in two sets", () => {
    expect(SETS.map((s) => s.slug)).toEqual([
      "modern-fantasy",
      "science-fiction",
      "contemporary-fiction",
      "contemporary-nonfiction",
      "classics",
    ]);
    const seen = new Set<string>();
    for (const s of SETS) {
      expect(s.books.length, s.slug).toBeGreaterThanOrEqual(50);
      expect(s.books.length, s.slug).toBeLessThanOrEqual(80);
      for (const b of s.books) {
        // By id, and by title too (a gap entry could be a book listed by id).
        for (const key of [
          b.id ? `id:${b.id}` : null,
          `t:${b.title.toLowerCase()}`,
        ]) {
          if (!key) continue;
          expect(seen.has(key), `${b.title} appears twice`).toBe(false);
          seen.add(key);
        }
      }
    }
  });

  it("every set has its own pack look and code", () => {
    expect(new Set(SETS.map((s) => s.code)).size).toBe(SETS.length);
    for (const s of SETS) expect(lookFor(s.slug)).toBe(s.slug);
  });

  it("at most two books per author in a set", () => {
    for (const s of SETS) {
      const counts = new Map<string, number>();
      for (const b of s.books)
        counts.set(b.author, (counts.get(b.author) ?? 0) + 1);
      for (const [a, n] of counts)
        expect(n, `${s.slug}: ${a}`).toBeLessThanOrEqual(2);
    }
  });
});
