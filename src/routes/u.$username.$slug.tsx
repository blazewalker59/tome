import { Link, createFileRoute, notFound } from "@tanstack/react-router";

import { Link2 } from "lucide-react";
import type { PublicPackPayload } from "@/server/user-packs";
import { Booster } from "@/components/Booster";
import { useToast } from "@/components/Toast";
import { formatDate } from "@/lib/format/date";
import {
  RARITIES_DESC,
  RARITY_STYLES,
  formatGenre,
  genreCode,
  joinMeta,
} from "@/lib/cards/style";
import { getMeFn } from "@/server/admin";
import { getPublicPackFn } from "@/server/user-packs";

interface MeView {
  id: string;
  username: string | null;
}

/**
 * Public pack page — `/u/$username/$slug`.
 *
 * Renders for anyone, signed-in or not:
 *   • Signed in → "Rip this pack" CTA links to `/rip/u/$username/$slug`,
 *     which reuses the editorial rip shell scoped to the creator's
 *     slug namespace.
 *   • Anonymous → "Sign in to rip" CTA that redirects to the auth
 *     flow. Kept as a plain anchor rather than a router Link because
 *     the sign-in flow is a full page transition, not a client
 *     navigation.
 *
 * The loader also reads `getMeFn` so we can vary the CTA copy and
 * avoid a flash of the wrong button state. If loading the pack fails
 * we throw the TanStack Router `notFound()` helper — the server fn
 * throws for private drafts and missing rows alike, which is what we
 * want (don't leak existence).
 */
export const Route = createFileRoute("/u/$username/$slug")({
  loader: async ({ params }) => {
    const [me, pack] = await Promise.all([
      getMeFn(),
      getPublicPackFn({
        data: { username: params.username, slug: params.slug },
      }).catch(() => null),
    ]);
    if (!pack) throw notFound();
    return { me, pack, username: params.username, slug: params.slug };
  },
  component: PublicPackPage,
});

function PublicPackPage() {
  const { me, pack, username, slug } = Route.useLoaderData() as {
    me: MeView | null;
    pack: PublicPackPayload;
    username: string;
    slug: string;
  };
  const creator = pack.creator;
  const toast = useToast();
  const counts = RARITIES_DESC.map(
    (r) => [r, pack.books.filter((b) => b.rarity === r).length] as const,
  );
  const max = Math.max(1, ...counts.map(([, n]) => n));
  const isMine = Boolean(me && creator && me.id === creator.id);

  async function copyLink() {
    const url = typeof window !== "undefined" ? window.location.href : "";
    try {
      await navigator.clipboard.writeText(url);
      toast.push({
        title: "Link copied",
        description: "Send it to someone who'd rip it.",
        tone: "success",
      });
    } catch {
      toast.push({ title: "Couldn't copy", description: url, tone: "neutral" });
    }
  }

  return (
    <main className="page-wrap py-6 sm:py-12">
      <div className="grid gap-8 lg:grid-cols-[1fr_380px] lg:gap-12">
        <div className="min-w-0">
          <header>
            <p className="eyebrow">
              Deck
              {creator && (
                <>
                  {" "}
                  by{" "}
                  <Link
                    to="/u/$username"
                    params={{ username: creator.username }}
                    className="no-underline hover:underline"
                  >
                    @{creator.username}
                  </Link>
                </>
              )}
              {pack.publishedAt
                ? ` · published ${formatDate(pack.publishedAt)}`
                : ""}
            </p>
            <h1 className="display mt-3 text-4xl font-black text-[var(--text)] sm:text-6xl">
              {pack.name}
            </h1>
            {pack.description && (
              <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[var(--text-dim)]">
                {pack.description}
              </p>
            )}
            {pack.genreTags.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2" aria-label="Genre tags">
                {pack.genreTags.map((t) => (
                  <li
                    key={t}
                    className="rounded-full border border-[var(--line-strong)] px-3 py-1 font-mono text-xs text-[var(--text-dim)]"
                  >
                    {t}
                  </li>
                ))}
              </ul>
            )}
          </header>

          {/* Rarity curve */}
          <ul
            className="mt-8 grid grid-cols-5 gap-2 sm:gap-3"
            aria-label="Rarity curve"
          >
            {counts.map(([r, n]) => (
              <li
                key={r}
                className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-2.5 sm:p-3"
              >
                <div className="flex h-16 items-end sm:h-20" aria-hidden>
                  <div
                    className="w-full rounded-md"
                    style={{
                      height: `${Math.max(6, (n / max) * 100)}%`,
                      background:
                        r === "foil"
                          ? "var(--holo)"
                          : r === "legendary"
                            ? "var(--ember)"
                            : `var(--rarity-${r})`,
                      opacity: n === 0 ? 0.25 : 1,
                    }}
                  />
                </div>
                <p className="mt-2 flex flex-col font-mono text-[10px] uppercase text-[var(--text-dim)] sm:flex-row sm:justify-between sm:text-[11px]">
                  <span className="truncate">{RARITY_STYLES[r].label}</span>
                  <span className="text-[var(--text)]">{n}</span>
                </p>
              </li>
            ))}
          </ul>

          {/* Card list */}
          <ol
            className="mt-6 space-y-2"
            aria-label={`${pack.books.length} cards`}
          >
            {pack.books.map((b, i) => (
              <li key={b.id}>
                <Link
                  to="/book/$id"
                  params={{ id: b.id }}
                  className="group relative flex h-16 items-center gap-4 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] pr-4 no-underline hover:border-[var(--line-strong)]"
                >
                  {b.coverUrl && (
                    <img
                      src={b.coverUrl}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="pointer-events-none absolute inset-y-0 right-0 h-full w-1/2 object-cover object-[center_30%] opacity-35 [mask-image:linear-gradient(90deg,transparent,#000_70%)]"
                    />
                  )}
                  <span className="grid h-full w-12 shrink-0 place-items-center bg-[var(--surface-muted)]">
                    <span className={RARITY_STYLES[b.rarity].gem} aria-hidden />
                    <span className="sr-only">
                      {RARITY_STYLES[b.rarity].label}
                    </span>
                  </span>
                  <span className="relative min-w-0 flex-1">
                    <span className="block truncate font-semibold text-[var(--text)]">
                      {b.title}
                    </span>
                    <span className="block truncate text-sm text-[var(--text-dim)]">
                      {joinMeta(b.authors.join(", "), formatGenre(b.genre))}
                    </span>
                  </span>
                  <span className="relative hidden rounded-lg bg-black/50 px-2 py-1 font-mono text-xs text-[var(--text)] sm:inline">
                    {genreCode(b.genre)} {String(i + 1).padStart(2, "0")}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </div>

        {/* The deck as a booster */}
        <aside className="h-fit lg:sticky lg:top-[calc(var(--header-h,64px)+1.5rem)]">
          <div className="panel rounded-3xl p-6">
            <h2 className="display text-lg font-bold text-[var(--text)]">
              {isMine ? "Your deck is a booster" : "This deck is a booster"}
            </h2>
            <div className="mx-auto mt-5 w-[62%] max-w-[230px]">
              <Booster
                name={pack.name}
                slug={pack.slug}
                genreTags={pack.genreTags}
                covers={pack.books.map((b) => b.coverUrl)}
                coverImageUrl={pack.coverImageUrl}
                series={
                  creator ? `Community · @${creator.username}` : "Community"
                }
                meta={`${pack.books.length} card pool`}
                price="5 cards"
                live
              />
            </div>
            <div className="mt-6 space-y-2">
              <RipCta me={me} username={username} slug={slug} />
              <button
                type="button"
                onClick={() => void copyLink()}
                className="btn-secondary w-full rounded-2xl px-6 text-sm"
              >
                <Link2 aria-hidden className="h-4 w-4" />
                Copy link
              </button>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-[var(--text-dim)]">
              Ripping draws five cards from this deck with the same rarity
              weighting as Tome&rsquo;s own boosters.
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}

function RipCta({
  me,
  username,
  slug,
}: {
  me: MeView | null;
  username: string;
  slug: string;
}) {
  if (!me) {
    // Anonymous: full page nav to sign-in. The rip route itself enforces
    // auth server-side so we don't need to round-trip.
    return (
      <a
        href="/sign-in"
        className="btn-primary w-full rounded-2xl px-6 text-sm"
      >
        Sign in to rip this deck
      </a>
    );
  }
  // Signed in: the shared rip shell under the user-pack namespace.
  return (
    <Link
      to="/rip/u/$username/$slug"
      params={{ username, slug }}
      className="btn-primary w-full rounded-2xl px-6 text-sm"
    >
      Rip this deck
    </Link>
  );
}
