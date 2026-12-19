import { useState } from "react";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { BookCheck, BookOpen, Star, Undo2 } from "lucide-react";
import type { CardAction } from "@/lib/cards/store";
import type { CardView } from "@/server/cards";
import { Card } from "@/components/cards/Card";
import { FINISH_STYLES, finishOf } from "@/lib/cards/style";
import { cardActionFn, getCardFn } from "@/server/cards";

/**
 * /card/$id — one card, and the upgrade path:
 *   unread proof → Start reading → Finished (rate it) → bound
 *   unread proof → "I'd already read it" → bound (before Tome)
 * Binding prints the bookplate: reader number, date, and a finish from your
 * rating (4★ gilt edge, 5★ holo).
 */
export const Route = createFileRoute("/card/$id")({
  loader: async ({ params }) => {
    try {
      return { view: await getCardFn({ data: { id: Number(params.id) } }) };
    } catch {
      throw notFound();
    }
  },
  component: CardPage,
});

function CardPage() {
  const initial = Route.useLoaderData().view;
  const [view, setView] = useState<CardView>(initial);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState<number | null>(
    initial.card.plate?.rating ?? null,
  );
  const plate = view.card.plate;

  async function act(action: CardAction) {
    setBusy(true);
    try {
      setView(await cardActionFn({ data: { id: view.card.id, action } }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page-wrap grid gap-8 px-4 pb-16 pt-6 sm:grid-cols-[minmax(0,340px)_1fr] sm:pt-10">
      <div className="mx-auto w-full max-w-[300px]">
        <Card card={view.card} live className="w-full" />
        <p className="mt-2 text-center font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
          Tap to flip
        </p>
      </div>

      <section className="text-center sm:text-left">
        <p className="eyebrow">
          {plate
            ? `${FINISH_STYLES[finishOf(view.card)].label} · ${plate.state === "bound" ? "Read" : plate.state === "reading" ? "Reading" : "Unread proof"}`
            : "Not in your binder"}
        </p>
        <h1 className="display mt-2 text-3xl font-black text-[var(--text)]">
          {view.card.title}
        </h1>
        <p className="mt-1 text-[var(--text-dim)]">
          {view.card.authors.join(", ")}
        </p>
        {view.card.set && (
          <Link
            to="/sets/$slug"
            params={{ slug: view.card.set.slug }}
            className="mt-2 inline-flex rounded-full border border-[var(--line)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)] no-underline"
          >
            {view.card.set.name} · #{view.card.set.number} of{" "}
            {view.card.set.total}
          </Link>
        )}
        <p className="mt-3 font-mono text-xs text-[var(--text-dim)]">
          {view.rating ? `★${view.rating.toFixed(2)} · ` : ""}
          {view.ratingsCount.toLocaleString("en-US")} Hardcover ratings ·{" "}
          {view.readersCount.toLocaleString("en-US")} readers
        </p>

        {!view.signedIn ? (
          <Link
            to="/sign-in"
            className="btn-primary mt-6 inline-flex rounded-2xl px-6 text-sm no-underline"
          >
            Sign in to collect cards
          </Link>
        ) : !plate ? (
          <p className="mt-6 text-sm text-[var(--text-dim)]">
            Not in your binder. Cards arrive from packs, the daily puzzle and
            your Hardcover import.
          </p>
        ) : (
          <div className="panel mt-6 space-y-4 rounded-3xl p-5 text-center">
            {plate.state !== "bound" && (
              <div className="flex flex-col gap-2 sm:flex-row">
                {plate.state === "proof" ? (
                  <button
                    disabled={busy}
                    onClick={() => void act({ type: "start" })}
                    className="btn-primary flex-1 rounded-2xl text-sm"
                  >
                    <BookOpen aria-hidden className="h-4 w-4" /> Start reading
                  </button>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() => void act({ type: "setAside" })}
                    className="btn-secondary flex-1 rounded-2xl text-sm"
                  >
                    <Undo2 aria-hidden className="h-4 w-4" /> Set aside
                  </button>
                )}
              </div>
            )}

            <div>
              <p className="text-sm text-[var(--text)]">
                {plate.state === "bound"
                  ? "Your rating"
                  : "Finished it? Rate it to set the card's finish"}
              </p>
              <Stars value={rating} onChange={setRating} />
              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
                4★ gilt edge · 5★ holo
              </p>
            </div>

            {plate.state === "bound" ? (
              <button
                disabled={busy}
                onClick={() => void act({ type: "rate", rating })}
                className="btn-secondary w-full rounded-2xl text-sm"
              >
                Save rating
              </button>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  disabled={busy}
                  onClick={() => void act({ type: "finish", rating })}
                  className={`${plate.state === "reading" ? "btn-primary" : "btn-secondary"} flex-1 rounded-2xl text-sm`}
                >
                  <BookCheck aria-hidden className="h-4 w-4" /> Finished: bind
                  it
                </button>
                {plate.state === "proof" && (
                  <button
                    disabled={busy}
                    onClick={() => void act({ type: "readBefore", rating })}
                    className="btn-secondary flex-1 rounded-2xl text-sm"
                  >
                    I&rsquo;d already read it
                  </button>
                )}
              </div>
            )}

            {plate.state === "bound" && (
              <p className="font-mono text-xs text-[var(--text-dim)]">
                {plate.readerNumber ? `Reader #${plate.readerNumber} · ` : ""}
                {plate.boundAt
                  ? `Read ${new Date(plate.boundAt).toLocaleDateString("en-US", { month: "long", year: "numeric" })}`
                  : "Read before Tome"}{" "}
                · From {plate.source}
              </p>
            )}
          </div>
        )}

        {view.card.description && (
          <p className="mt-6 text-left text-sm leading-relaxed text-[var(--text-dim)]">
            {view.card.description}
          </p>
        )}
        <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
          Book data from Hardcover ·{" "}
          <a href="https://hardcover.app" target="_blank" rel="noreferrer">
            hardcover.app
          </a>
        </p>
      </section>
    </main>
  );
}

function Stars({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <div
      className="mt-2 flex justify-center gap-1.5"
      role="radiogroup"
      aria-label="Rating"
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const on = (value ?? 0) >= n;
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} star${n === 1 ? "" : "s"}`}
            onClick={() => onChange(value === n ? null : n)}
            className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--line)] bg-[var(--panel)]"
          >
            <Star
              aria-hidden
              className={`h-5 w-5 ${on ? "fill-[var(--gold)] text-[var(--gold)]" : "text-[var(--text-faint)]"}`}
            />
          </button>
        );
      })}
    </div>
  );
}
