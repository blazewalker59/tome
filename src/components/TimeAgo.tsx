import { useEffect, useState } from "react";
import { formatDate, formatDateTime } from "@/lib/format/date";

/**
 * Hydration-safe relative time. Server render and first client render both
 * print the absolute UTC date (identical on both sides); after mount it
 * upgrades to "3h ago" and keeps itself fresh once a minute.
 */
export function TimeAgo({ ms, className }: { ms: number; className?: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <time
      dateTime={new Date(ms).toISOString()}
      title={formatDateTime(ms)}
      className={className}
    >
      {now === null ? formatDate(ms) : relative(ms, now)}
    </time>
  );
}

export function relative(epochMs: number, now: number): string {
  const seconds = Math.round((now - epochMs) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.round(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  return formatDate(epochMs);
}
