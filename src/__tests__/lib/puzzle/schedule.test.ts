import { describe, expect, it } from "vitest";
import {
  MODE_LABEL,
  WEEKLY_ROTATION,
  addDays,
  isValidDate,
  modeForDate,
  puzzleNumber,
  secondsUntilNextDay,
  tomeToday,
} from "@/lib/puzzle/schedule";

describe("Tome day (midnight America/New_York)", () => {
  it("rolls over at midnight Eastern, not UTC", () => {
    // 04:59 UTC on Dec 19 is 23:59 Dec 18 in New York (EST, UTC−5).
    expect(tomeToday(new Date("2026-12-19T04:59:00Z"))).toBe("2026-12-18");
    expect(tomeToday(new Date("2026-12-19T05:00:00Z"))).toBe("2026-12-19");
    // Summer: EDT is UTC−4.
    expect(tomeToday(new Date("2027-07-01T03:59:00Z"))).toBe("2027-06-30");
    expect(tomeToday(new Date("2027-07-01T04:00:00Z"))).toBe("2027-07-01");
  });

  it("counts down to the next Eastern midnight", () => {
    expect(secondsUntilNextDay(new Date("2026-12-19T04:00:00Z"))).toBe(3600);
  });
});

describe("weekly rotation", () => {
  it("plays every mode once a week, alternating numbers and words", () => {
    // 2026-12-21 is a Monday.
    const week = Array.from({ length: 7 }, (_, i) =>
      modeForDate(addDays("2026-12-21", i)),
    );
    expect(week).toEqual([
      "highest",
      "author",
      "closest",
      "lowest",
      "title",
      "exact",
      "middle",
    ]);
    expect(new Set(WEEKLY_ROTATION).size).toBe(7);
    for (const m of WEEKLY_ROTATION) expect(MODE_LABEL[m]).toBeTruthy();
  });

  it("numbers puzzles from the epoch and validates dates strictly", () => {
    expect(puzzleNumber("2026-12-01")).toBe(1);
    expect(puzzleNumber("2027-01-01")).toBe(32);
    expect(isValidDate("2026-02-29")).toBe(false);
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("2026-1-01")).toBe(false);
  });
});
