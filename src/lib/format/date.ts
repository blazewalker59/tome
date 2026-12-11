/**
 * Deterministic date formatting for SSR-rendered UI.
 *
 * Why this exists: `new Date(ms).toLocaleDateString()` formats in the
 * *runtime's* locale and timezone. The Worker renders in UTC/en-US; the
 * browser re-renders in the user's zone and locale. Any date near midnight
 * (or any non-US locale) then renders different text on each side, React
 * throws a hydration mismatch, and the whole subtree is re-rendered on the
 * client — the bug that hit /book/$id ("Added 11/28/2026" vs "11/29/2026"),
 * /library/reading and /packs.
 *
 * Every date shown in server-rendered markup goes through these helpers,
 * which pin both the locale and the timezone so server and client agree by
 * construction. Day-level dates are shown in UTC; for "when did I rip this"
 * a day of drift at the edges is an acceptable trade for markup that can
 * never disagree with itself.
 */

const DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
});

const DATE_NO_YEAR = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

const DATE_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

const NUMBER = new Intl.NumberFormat("en-US");

type DateInput = number | Date | null | undefined;

function toDate(input: DateInput): Date | null {
  if (input === null || input === undefined) return null;
  const d = input instanceof Date ? input : new Date(input);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "Nov 28, 2026". Empty string for missing/invalid input. */
export function formatDate(input: DateInput): string {
  const d = toDate(input);
  return d ? DATE.format(d) : "";
}

/**
 * "Nov 28" when `input` falls in the same UTC year as `now`, else
 * "Nov 28, 2025". `now` is a parameter (not `Date.now()` inside) so a
 * caller that needs hydration safety can pass a value captured once on the
 * server and shipped with the loader data.
 */
export function formatShortDate(input: DateInput, now: number): string {
  const d = toDate(input);
  if (!d) return "";
  const sameYear = d.getUTCFullYear() === new Date(now).getUTCFullYear();
  return sameYear ? DATE_NO_YEAR.format(d) : DATE.format(d);
}

/** "Nov 28, 2026, 3:04 PM UTC" — for tooltips/admin timestamps. */
export function formatDateTime(input: DateInput): string {
  const d = toDate(input);
  return d ? DATE_TIME.format(d) : "";
}

/** "10,800" — locale-pinned so counts render identically on both sides. */
export function formatNumber(n: number): string {
  return NUMBER.format(n);
}
