import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { BookCheck, Check, Copy, Package, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import type { DailyView, DemoParams, RevealView } from "@/server/daily";
import { CoverImage } from "@/components/CoverImage";
import { saveDailyBooksFn } from "@/server/daily";

/**
 * The end-of-game panel shared by every mode: the answer (children), the
 * share string, the puzzle pack, and "keep today's books" (tap the ones
 * you've read → read cards; the rest → unread proofs).
 */

interface KeepBook {
  id: number;
  title: string;
  coverUrl: string | null;
}

function formatCountdown(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function DailyEnd({
  view,
  demo,
  won,
  title,
  share,
  reveal,
  keepBooks,
  onReplay,
  children,
}: {
  view: DailyView;
  demo?: DemoParams;
  won: boolean;
  title: string;
  share: string;
  reveal: RevealView | null;
  keepBooks: ReadonlyArray<KeepBook>;
  onReplay?: () => void;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(share);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="panel rounded-3xl p-5 text-center"
      aria-live="polite"
    >
      <p className="eyebrow">
        {won ? "Pulled it off" : "The shelf wins today"}
      </p>
      <h2
        className={`display mt-2 text-3xl font-black ${won ? "text-holo" : "text-[var(--text)]"}`}
      >
        {title}
      </h2>
      {reveal ? (
        children
      ) : (
        <p className="mt-4 text-sm text-[var(--text-dim)]">Revealing…</p>
      )}

      <pre className="mt-5 whitespace-pre-wrap rounded-2xl border border-[var(--line)] bg-[var(--surface-muted)] px-4 py-3 text-left font-mono text-sm leading-relaxed text-[var(--text)]">
        {share.split("\n").map((line, i) =>
          isSquares(line) ? (
            // Word-mode rows are one square per letter: keep each on one
            // line, shrinking for long answers instead of wrapping.
            <span
              key={i}
              className="block whitespace-nowrap leading-tight"
              style={{ fontSize: squareSize(line) }}
            >
              {line}
            </span>
          ) : (
            <span key={i} className="block">
              {line}
            </span>
          ),
        )}
      </pre>
      <button
        type="button"
        onClick={copy}
        className="btn-primary mt-3 w-full rounded-2xl text-sm"
      >
        {copied ? (
          <Check aria-hidden className="h-4 w-4" />
        ) : (
          <Copy aria-hidden className="h-4 w-4" />
        )}
        {copied ? "Copied" : "Copy result"}
      </button>

      {reveal && <PackLine pack={reveal.pack} />}
      {reveal && (
        <KeepBooksBox
          books={keepBooks}
          signedIn={view.signedIn}
          storageKey={`tome-daily:kept:${view.date}:${view.mode}:${demo?.salt ?? "live"}`}
          demo={demo}
        />
      )}

      {!view.demo && <NextPuzzle seconds={view.nextInSeconds} />}
      {onReplay && (
        <button
          type="button"
          onClick={onReplay}
          className="mx-auto mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--pink)] hover:text-[var(--text)]"
        >
          <RotateCcw aria-hidden className="h-3 w-3" />
          Demo: replay this board
        </button>
      )}
    </motion.section>
  );
}

function NextPuzzle({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const started = Date.now();
    const t = setInterval(
      () =>
        setLeft(
          Math.max(0, seconds - Math.floor((Date.now() - started) / 1000)),
        ),
      30_000,
    );
    return () => clearInterval(t);
  }, [seconds]);
  return (
    <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
      Next puzzle in {formatCountdown(left)} · midnight ET
    </p>
  );
}

function PackLine({ pack }: { pack: RevealView["pack"] }) {
  if (pack === "sign-in") return null;
  return (
    <Link
      to="/packs"
      className="mt-3 flex items-center gap-3 rounded-2xl border border-[var(--accent)] bg-[rgba(198,255,61,0.08)] px-4 py-3 text-left no-underline"
    >
      <Package aria-hidden className="h-5 w-5 shrink-0 text-[var(--accent)]" />
      <span className="flex-1 text-sm text-[var(--text)]">
        {pack === "granted"
          ? "+1 Puzzle pack for finishing"
          : "Today's puzzle pack is already yours"}
      </span>
      <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent)]">
        Open →
      </span>
    </Link>
  );
}

function KeepBooksBox({
  books,
  signedIn,
  storageKey,
  demo,
}: {
  books: ReadonlyArray<KeepBook>;
  signedIn: boolean;
  storageKey: string;
  demo?: DemoParams;
}) {
  const [read, setRead] = useState<Array<number>>([]);
  const [kept, setKept] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      setKept(window.localStorage.getItem(storageKey));
    } catch {
      setKept(null);
    }
  }, [storageKey]);

  if (!signedIn) {
    return (
      <div className="mt-4 rounded-2xl border border-[var(--line)] p-4 text-center">
        <p className="text-sm text-[var(--text)]">
          Keep{" "}
          {books.length === 1 ? "this book" : `these ${books.length} books`} as
          cards and collect today&rsquo;s puzzle pack.
        </p>
        <Link
          to="/sign-in"
          search={{ redirect: "/" }}
          className="btn-secondary mt-3 w-full rounded-2xl text-sm no-underline"
        >
          Sign in to keep them
        </Link>
      </div>
    );
  }
  if (kept) {
    return (
      <Link
        to="/binder"
        className="mt-3 flex items-center gap-3 rounded-2xl border border-[var(--line)] px-4 py-3 text-left text-sm text-[var(--text)] no-underline"
      >
        <BookCheck
          aria-hidden
          className="h-5 w-5 text-[var(--rarity-uncommon)]"
        />
        <span className="flex-1">{kept}</span>
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
          Binder →
        </span>
      </Link>
    );
  }
  async function save() {
    setBusy(true);
    try {
      const r = await saveDailyBooksFn({ data: { readIds: read, demo } });
      const msg =
        r.bound + r.proofs === 0
          ? "Already in your binder"
          : `Added ${r.proofs} unread${r.bound ? ` and ${r.bound} read` : ""} to your binder`;
      setKept(msg);
      window.localStorage.setItem(storageKey, msg);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 rounded-2xl border border-[var(--line)] p-4 text-center">
      <p className="text-sm text-[var(--text)]">Keep today&rsquo;s books</p>
      <p className="mt-0.5 text-xs text-[var(--text-dim)]">
        Tap any you&rsquo;ve already read. The rest join your binder as unread
        proofs.
      </p>
      <ul className="mt-3 flex flex-wrap justify-center gap-2">
        {books.map((b) => {
          const on = read.includes(b.id);
          return (
            <li key={b.id} className="w-[calc(20%-0.4rem)]">
              <button
                type="button"
                aria-pressed={on}
                aria-label={`${b.title}: ${on ? "read" : "not read"}`}
                onClick={() =>
                  setRead((r) =>
                    on ? r.filter((x) => x !== b.id) : [...r, b.id],
                  )
                }
                className={`relative block w-full overflow-hidden rounded-lg border-2 ${on ? "border-[var(--rarity-uncommon)]" : "border-transparent"}`}
              >
                <CoverImage
                  src={b.coverUrl ?? ""}
                  alt=""
                  className={`aspect-[2/3] w-full object-cover ${on ? "" : "opacity-60 grayscale"}`}
                />
                {on && (
                  <span className="absolute right-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-[var(--rarity-uncommon)] text-[var(--bg)]">
                    <Check aria-hidden className="h-3 w-3" />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        disabled={busy}
        onClick={save}
        className="btn-secondary mt-3 w-full rounded-2xl text-sm"
      >
        {busy
          ? "Saving…"
          : read.length > 0
            ? `Keep all · ${read.length} marked read`
            : "Keep all as unread"}
      </button>
    </div>
  );
}

const SQUARES =
  /^(?:\u2B1B|[\u{1F7E5}-\u{1F7EB}]|\u{1F3AF}|\u2B06|\u2B07|\uFE0F|\s)+$/u;

function isSquares(line: string): boolean {
  return line.length > 0 && SQUARES.test(line);
}

/** Fit a row of n squares in ~270px (a 390px phone's share panel). */
function squareSize(line: string): string {
  const n = [...line.replace(/\uFE0F/g, "")].length;
  return `${Math.max(7, Math.min(14, Math.floor(270 / (n * 1.3))))}px`;
}
