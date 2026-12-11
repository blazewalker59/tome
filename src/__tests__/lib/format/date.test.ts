import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatShortDate,
} from "@/lib/format/date";
import { relative } from "@/components/TimeAgo";

// 2026-11-28T23:30:00Z — late on the 28th in UTC, already the 29th east of
// UTC. The old `toLocaleDateString()` rendered this differently on the
// Worker (UTC) and in a browser in, say, Sydney: the hydration bug.
const NEAR_MIDNIGHT = Date.UTC(2026, 10, 28, 23, 30);

describe("formatDate", () => {
  it("is pinned to UTC and en-US, so server and client always agree", () => {
    expect(formatDate(NEAR_MIDNIGHT)).toBe("Nov 28, 2026");
  });

  it("does not depend on the process timezone", () => {
    const tz = process.env.TZ;
    try {
      process.env.TZ = "Australia/Sydney";
      expect(formatDate(NEAR_MIDNIGHT)).toBe("Nov 28, 2026");
    } finally {
      process.env.TZ = tz;
    }
  });

  it("accepts Date objects and tolerates missing or invalid input", () => {
    expect(formatDate(new Date(NEAR_MIDNIGHT))).toBe("Nov 28, 2026");
    expect(formatDate(null)).toBe("");
    expect(formatDate(undefined)).toBe("");
    expect(formatDate(Number.NaN)).toBe("");
  });
});

describe("formatShortDate", () => {
  it("drops the year within the same UTC year and keeps it otherwise", () => {
    const now = Date.UTC(2026, 11, 10);
    expect(formatShortDate(NEAR_MIDNIGHT, now)).toBe("Nov 28");
    expect(formatShortDate(Date.UTC(2025, 0, 3), now)).toBe("Jan 3, 2025");
  });
});

describe("formatDateTime / formatNumber", () => {
  it("labels the timezone explicitly", () => {
    expect(formatDateTime(NEAR_MIDNIGHT)).toMatch(/11:30\s?PM UTC/);
  });
  it("uses en-US grouping", () => {
    expect(formatNumber(10800)).toBe("10,800");
  });
});

describe("relative (TimeAgo, after mount)", () => {
  const now = Date.UTC(2026, 11, 10, 12);
  it("buckets recent times", () => {
    expect(relative(now - 20_000, now)).toBe("just now");
    expect(relative(now - 5 * 60_000, now)).toBe("5m ago");
    expect(relative(now - 3 * 3_600_000, now)).toBe("3h ago");
    expect(relative(now - 2 * 86_400_000, now)).toBe("2d ago");
  });
  it("falls back to the deterministic date for old times", () => {
    expect(relative(NEAR_MIDNIGHT - 60 * 86_400_000, now)).toBe("Sep 29, 2026");
  });
});
