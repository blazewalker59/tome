import { useEffect, useState, useTransition } from "react";
import {
  Link,
  createFileRoute,
  notFound,
  useRouter,
} from "@tanstack/react-router";
import { Check, Star, Trash2 } from "lucide-react";
import type { BookDetailPayload } from "@/server/collection";
import type { ReadingEntry, ReadingStatus } from "@/server/reading";
import { formatDate } from "@/lib/format/date";
import { bookRowToCardData } from "@/lib/cards/book-to-card";
import { Card } from "@/components/cards/Card";
import { useToast } from "@/components/Toast";
import {
  RARITY_STYLES,
  formatGenre,
  genreCode,
  joinMeta,
} from "@/lib/cards/style";
import { getBookFn } from "@/server/collection";
import {
  deleteReadingEntryFn,
  getReadingEntryFn,
  upsertReadingEntryFn,
} from "@/server/reading";

/**
 * Book detail route: `/book/:id`.
 *
 * Public page. The book itself, its pack memberships, and metadata are
 * visible to anyone with the link (including signed-out visitors) —
 * books are not a secret, and shareable book pages are a natural
 * entry point from elsewhere on the web.
 *
 * Signed-in users see a Reading panel regardless of whether they own
 * the card. Reading-log state is independent of ownership (see the
 * `reading_entries` table in `src/db/schema.ts`). Owners additionally
 * see a "Your copy" block with acquisition details. Non-owners still
 * get a rip-to-unlock CTA further down.
 */
export const Route = createFileRoute("/book/$id")({
  loader: async ({ params }) => {
    const [data, readingEntry] = await Promise.all([
      getBookFn({ data: { bookId: params.id } }),
      // The reading-entry fetch throws for anonymous callers because
      // the server fn requires a session. That's fine: anonymous users
      // don't have entries to load, and we fall through to null.
      getReadingEntryFn({ data: { bookId: params.id } }).catch(() => null),
    ]);
    if (!data) throw notFound();
    return { data, readingEntry };
  },
  component: BookDetailPage,
});

function BookDetailPage() {
  const { data, readingEntry } = Route.useLoaderData();
  const card = bookRowToCardData(data.book);
  // `ownership !== null` is the signed-in flag (null for anonymous callers);
  // the reading panel no longer depends on owning the card.
  const signedIn = data.ownership !== null;

  return (
    <main className="page-wrap py-6 sm:py-12">
      <Link
        to="/library/collection"
        className="inline-flex min-h-9 items-center gap-1 font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-dim)] no-underline hover:text-[var(--text)]"
      >
        ← Binder
      </Link>

      <div className="mt-4 grid items-start gap-10 lg:grid-cols-[minmax(0,440px)_1fr] lg:gap-16">
        {/* Showcase: the live card on a holo pedestal. Tap to flip. */}
        <div className="relative mx-auto w-full max-w-[340px] lg:sticky lg:top-[calc(var(--header-h,64px)+2rem)] lg:max-w-none">
          <div
            aria-hidden
            className="absolute inset-[-12%] -z-10 rounded-full bg-[conic-gradient(from_0deg,#7cf5ff,#b78cff,#ff8ad8,#ffe27a,#7cffb2,#7cf5ff)] opacity-30 blur-[70px]"
          />
          <div className="mx-auto w-full max-w-[380px]">
            <Card card={card} live className="w-full" />
          </div>
          <p className="mt-4 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
            Tap the card to flip it
          </p>
        </div>

        <div className="min-w-0 space-y-6">
          <BookHero detail={data} />

          {signedIn ? (
            <ReadingPanel bookId={data.book.id} initialEntry={readingEntry} />
          ) : (
            <UnlockCta signedIn={false} />
          )}

          {signedIn && data.ownership?.owned && (
            <OwnerMetaPanel ownership={data.ownership} />
          )}

          {signedIn && !data.ownership?.owned && <UnlockCta signedIn={true} />}
        </div>
      </div>
    </main>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Hero: title + badges + metadata + description
// ─────────────────────────────────────────────────────────────────────────────

function BookHero({ detail }: { detail: BookDetailPayload }) {
  const { book, packs, ownership } = detail;
  const rarity = RARITY_STYLES[book.rarity];
  const genreLabel = formatGenre(book.genre);

  return (
    <section className="rise-in">
      <p className="eyebrow">{joinMeta(genreLabel, genreCode(book.genre))}</p>
      <h1 className="display mt-3 text-4xl font-black text-[var(--text)] sm:text-6xl">
        {book.title}
      </h1>
      <p className="mt-3 text-lg text-[var(--text-dim)]">
        {book.authors.join(", ")}
      </p>

      <ul className="mt-5 flex flex-wrap gap-2 font-mono text-xs">
        <li
          className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 font-semibold ${
            book.rarity === "foil"
              ? "bg-[image:var(--holo)] text-[var(--bg)]"
              : book.rarity === "legendary"
                ? "bg-[image:var(--ember)] text-[var(--bg)]"
                : `${rarity.gemBg} ${rarity.gemText}`
          }`}
        >
          <span className={rarity.gem} aria-hidden />
          {rarity.label}
          {book.rarity === "legendary" && " · top 1% of books"}
        </li>
        {ownership?.owned && (
          <li className="rounded-xl border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-[var(--text)]">
            You own ×{ownership.quantity}
          </li>
        )}
        {packs.length > 0 && (
          <li className="rounded-xl border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-[var(--text-dim)]">
            In {packs.length} pack{packs.length === 1 ? "" : "s"}
          </li>
        )}
      </ul>

      {book.description && (
        <p className="mt-6 max-w-prose text-base leading-relaxed text-[var(--text)]/90">
          {book.description.replace(/[*_]{1,2}/g, "")}
        </p>
      )}

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Meta
          label="Pages"
          value={book.pageCount ? `${book.pageCount}` : "—"}
        />
        <Meta
          label="Published"
          value={book.publishedYear ? `${book.publishedYear}` : "—"}
        />
        <Meta label="Genre" value={genreLabel} />
        <Meta label="Rarity" value={rarity.label} />
      </dl>

      {book.moodTags.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-2" aria-label="Mood tags">
          {book.moodTags.map((tag) => (
            <li
              key={tag}
              className="rounded-full border border-[var(--line-strong)] px-3 py-1 text-sm text-[var(--text-dim)]"
            >
              {tag}
            </li>
          ))}
        </ul>
      )}

      {packs.length > 0 && (
        <p className="mt-6 text-sm text-[var(--text-dim)]">
          Found in{" "}
          {packs.map((p, i) => (
            <span key={p.id}>
              <span className="text-[var(--text)]">{p.name}</span>
              {i < packs.length - 1 && " · "}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3">
      <dt className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
        {label}
      </dt>
      <dd className="display mt-1.5 truncate text-lg font-bold text-[var(--text)] sm:text-xl">
        {value}
      </dd>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Reading panel — status / rating / notes for the signed-in viewer
//
// Shown regardless of card ownership. When the user has no entry yet,
// a compact "Log this book" CTA row renders with the three status
// buttons as the primary action; picking one creates the entry. Once
// an entry exists, the full editor renders.
// ─────────────────────────────────────────────────────────────────────────────

const STATUS_OPTIONS: Array<{
  value: ReadingStatus;
  label: string;
  grant?: string;
}> = [
  { value: "tbr", label: "Want to read" },
  { value: "reading", label: "Reading", grant: "+5" },
  { value: "finished", label: "Finished", grant: "+100" },
];

function ReadingPanel({
  bookId,
  initialEntry,
}: {
  bookId: string;
  initialEntry: ReadingEntry | null;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const toast = useToast();

  // Entry state mirrors the server response. A null entry means the
  // user hasn't logged this book; the first status click creates it.
  const [entry, setEntry] = useState<ReadingEntry | null>(initialEntry);
  const [note, setNote] = useState(initialEntry?.note ?? "");
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Keep local state in sync when the loader invalidates (e.g. after
  // editing in another tab). Derived fields like `note` also reset.
  useEffect(() => {
    setEntry(initialEntry);
    setNote(initialEntry?.note ?? "");
  }, [initialEntry]);

  const save = async (patch: {
    status?: ReadingStatus;
    rating?: number | null;
    note?: string | null;
  }) => {
    setError(null);
    try {
      const res = await upsertReadingEntryFn({
        data: { bookId, ...patch },
      });
      setEntry(res.entry);
      setSavedAt(Date.now());

      for (const g of res.grants) {
        if (g.reason === "start_reading") {
          toast.push({
            title: "Started reading",
            description: "Finish the book for a bigger payout.",
            tone: "shard",
            amount: g.amount,
          });
        } else if (g.reason === "finish_reading") {
          toast.push({
            title: "Book finished",
            description: "Nice work — enough to rip a fresh pack.",
            tone: "shard",
            amount: g.amount,
          });
        }
      }

      // When the finish grant was withheld by the 1-hour guard, tell
      // the user rather than silently skipping — otherwise they'll
      // wonder why no toast fired.
      if (res.finishGuardSuppressed) {
        toast.push({
          title: "No shards this time",
          description:
            "Finish a book at least an hour after starting to earn shards.",
          tone: "neutral",
        });
      }

      startTransition(() => {
        void router.invalidate();
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save");
    }
  };

  const onRemove = async () => {
    try {
      await deleteReadingEntryFn({ data: { bookId } });
      setEntry(null);
      setNote("");
      startTransition(() => {
        void router.invalidate();
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to remove");
    }
  };

  // ── Unlogged state ─────────────────────────────────────────────
  if (!entry) {
    return (
      <section className="panel rounded-3xl p-6 sm:p-7">
        <p className="eyebrow">Reading log</p>
        <h2 className="display mt-1 text-xl font-bold text-[var(--text)] sm:text-2xl">
          Log this book
        </h2>
        <p className="mt-2 max-w-prose text-sm text-[var(--text-dim)]">
          Track your reading and earn shards — 5 when you start, 100 when you
          finish.
        </p>
        <div
          role="radiogroup"
          aria-label="Reading status"
          className="mt-4 flex flex-wrap gap-2"
        >
          {STATUS_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={false}
              onClick={() => void save({ status: o.value })}
              className="view-tab"
            >
              {o.label}
              {o.grant && (
                <span className="font-mono text-xs opacity-70">
                  {o.grant} ◆
                </span>
              )}
            </button>
          ))}
        </div>
        {error && <p className="mt-3 text-xs text-[var(--danger)]">{error}</p>}
      </section>
    );
  }

  // ── Logged state ───────────────────────────────────────────────
  const rating = entry.rating;
  return (
    <section className="panel rounded-3xl p-6 sm:p-7">
      <div className="mb-5 flex items-baseline justify-between gap-3">
        <div>
          <p className="eyebrow">Reading log</p>
          <h2 className="display mt-1 text-xl font-bold text-[var(--text)] sm:text-2xl">
            Your progress
          </h2>
        </div>
        <SaveIndicator savedAt={savedAt} error={error} />
      </div>

      {/* Status — three-state segmented control. */}
      <div className="mb-6">
        <p className="font-mono mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-dim)]">
          Status
        </p>
        <div
          role="radiogroup"
          aria-label="Reading status"
          className="flex flex-wrap gap-2"
        >
          {STATUS_OPTIONS.map((o) => {
            const active = entry.status === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => void save({ status: o.value })}
                className={`view-tab ${active ? "is-active" : ""}`}
              >
                {active && <Check aria-hidden className="h-3.5 w-3.5" />}
                {o.label}
                {o.grant && (
                  <span className="ml-1 font-mono text-xs opacity-70">
                    {o.grant} ◆
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Rating — 5 star buttons; click the active max to clear. */}
      <div className="mb-6">
        <p className="font-mono mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-dim)]">
          Rating
        </p>
        <div
          role="radiogroup"
          aria-label="Rating"
          className="flex items-center gap-1"
        >
          {[1, 2, 3, 4, 5].map((n) => {
            const filled = rating !== null && n <= rating;
            return (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} star${n === 1 ? "" : "s"}`}
                onClick={() => {
                  const next = rating === n ? null : n;
                  void save({ rating: next });
                }}
                className="p-1 text-[var(--text-dim)] transition-colors hover:text-[var(--text)]"
              >
                <Star
                  aria-hidden
                  className={`h-6 w-6 ${filled ? "fill-[var(--accent)] text-[var(--accent)]" : ""}`}
                />
              </button>
            );
          })}
          {rating !== null && (
            <button
              type="button"
              onClick={() => void save({ rating: null })}
              className="font-mono ml-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-dim)] underline-offset-4 hover:text-[var(--text)] hover:underline"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Note — small textarea, saves on blur. */}
      <div>
        <label
          htmlFor="book-note"
          className="font-mono mb-2 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-dim)]"
        >
          Notes
        </label>
        <textarea
          id="book-note"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => {
            const next = note.trim() === "" ? null : note;
            const prev = entry.note ?? null;
            if (next !== prev) void save({ note: next });
          }}
          placeholder="Thoughts, quotes, or where you left off…"
          className="input-field w-full rounded-xl px-3 py-2 text-sm"
          maxLength={2000}
        />
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
          {entry.startedAt && <>Started {formatDate(entry.startedAt)}</>}
          {entry.startedAt && entry.finishedAt && " · "}
          {entry.finishedAt && <>Finished {formatDate(entry.finishedAt)}</>}
        </div>
        <button
          type="button"
          onClick={() => void onRemove()}
          className="btn-secondary btn-danger min-h-9 rounded-2xl px-3 text-xs"
        >
          <Trash2 aria-hidden className="h-3 w-3" />
          Remove from log
        </button>
      </div>
    </section>
  );
}

function SaveIndicator({
  savedAt,
  error,
}: {
  savedAt: number | null;
  error: string | null;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!savedAt) return;
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 1800);
    return () => clearTimeout(t);
  }, [savedAt]);

  if (error) {
    return (
      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--danger)]">
        {error}
      </span>
    );
  }
  if (!visible) return null;
  return (
    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-dim)]">
      Saved
    </span>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Owner meta — ownership/acquisition details for users who own the card
// ─────────────────────────────────────────────────────────────────────────────

function OwnerMetaPanel({
  ownership,
}: {
  ownership: NonNullable<BookDetailPayload["ownership"]>;
}) {
  if (!ownership.owned || !ownership.firstAcquiredAt) return null;
  return (
    <section className="panel rounded-3xl px-6 py-4 sm:px-7">
      <p className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-dim)]">
        Your copy · Added {formatDate(ownership.firstAcquiredAt)}
        {ownership.quantity > 1 && ` · ${ownership.quantity} copies`}
      </p>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Unlock CTA — shown to non-owners (incl. anonymous)
// ─────────────────────────────────────────────────────────────────────────────

function UnlockCta({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="panel rounded-3xl p-6 sm:p-7">
      <p className="eyebrow">Not a card in your collection</p>
      <h2 className="display mt-1 text-xl font-bold text-[var(--text)] sm:text-2xl">
        Rip a pack to add it
      </h2>
      <p className="mt-2 max-w-xl text-sm text-[var(--text-dim)]">
        {signedIn
          ? "Logging the book above doesn't require owning the card. Rip a pack to add this book as a card in your collection."
          : "Sign in to start tracking your reading and building your card collection."}
      </p>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <Link to="/rip" className="btn-primary rounded-2xl px-6 text-sm">
          Rip a pack
        </Link>
        {!signedIn && (
          <Link
            to="/sign-in"
            className="btn-secondary rounded-2xl px-6 text-sm"
          >
            Sign in
          </Link>
        )}
      </div>
    </section>
  );
}
