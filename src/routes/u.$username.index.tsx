import { useState } from "react";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";

import type { PublicProfilePayload } from "@/server/user-packs";
import type { FollowStatePayload } from "@/server/social";
import { Booster } from "@/components/Booster";
import { getPublicProfileFn } from "@/server/user-packs";
import { getFollowStateFn } from "@/server/social";
import { getMeFn } from "@/server/admin";
import { FollowButton } from "@/components/FollowButton";

/**
 * Public creator profile.
 *
 * Anonymous-friendly — shows the creator's published packs and nothing
 * else (drafts stay private). Rendered via loader-driven SSR so the
 * profile is crawlable and shareable without a client round-trip.
 *
 * Username is the URL-param, not the user id, so links are human-
 * readable. The `users.username` column is `unique` so there's exactly
 * one profile per slug.
 *
 * Social: the loader fetches follow state in parallel with the
 * profile + viewer identity. The follow button renders only for
 * signed-in non-self viewers; anonymous viewers see a "Sign in to
 * follow" link instead, which preserves the action shape without
 * forcing them through auth before they've decided to engage.
 */
export const Route = createFileRoute("/u/$username/")({
  loader: async ({ params }) => {
    try {
      const [profile, followState, me] = await Promise.all([
        getPublicProfileFn({ data: { username: params.username } }),
        getFollowStateFn({ data: { username: params.username } }),
        getMeFn(),
      ]);
      return { profile, followState, me };
    } catch {
      // Any error → 404. The fn throws "User @x not found" for misses;
      // we don't distinguish that from transient failures at the route
      // boundary because either way the user should see a not-found UI.
      throw notFound();
    }
  },
  component: ProfilePage,
});

function ProfilePage() {
  const { profile, followState, me } = Route.useLoaderData() as {
    profile: PublicProfilePayload;
    followState: FollowStatePayload;
    me: { id: string; username: string | null } | null;
  };
  const { user, packs } = profile;

  // Local mirrors of the social counts so an optimistic toggle in
  // FollowButton can update the header without a route refetch. The
  // initial values come from the loader; subsequent server responses
  // overwrite via `onChange`.
  const [followerCount, setFollowerCount] = useState(followState.followerCount);
  const [followingNow, setFollowingNow] = useState(followState.viewerFollows);
  const followingCount = followState.followingCount;

  const isSelf = followState.isSelf;
  const showFollowButton = Boolean(me) && !isSelf;
  const showSignInPrompt = !me && !isSelf;

  return (
    <main className="page-wrap py-6 sm:py-12">
      <header className="mb-6 flex flex-wrap items-center gap-4 sm:mb-8">
        {user.avatarUrl ? (
          <img
            src={user.avatarUrl}
            alt=""
            className="h-16 w-16 rounded-full object-cover"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="h-16 w-16 rounded-full bg-[image:var(--ember)]" />
        )}
        <div className="min-w-[12rem] flex-1">
          <p className="eyebrow">@{user.username}</p>
          <h1 className="display mt-2 text-3xl font-black text-[var(--text)] [overflow-wrap:normal] sm:text-5xl">
            {user.displayName ?? user.username}
          </h1>
          {/* Counts row. Plural-aware so "1 follower" / "2 followers"
              reads naturally. Tabular nums keeps the digits aligned
              when the counts tick during an optimistic follow. */}
          <p className="mt-1 text-xs text-[var(--text-dim)]">
            <span className="tabular-nums">{followerCount}</span>{" "}
            {followerCount === 1 ? "follower" : "followers"}
            <span className="mx-2 opacity-50">·</span>
            <span className="tabular-nums">{followingCount}</span> following
          </p>
        </div>
        {showFollowButton && (
          <FollowButton
            username={user.username}
            initialFollowing={followingNow}
            onChange={({ following, followerCount: nextCount }) => {
              setFollowingNow(following);
              setFollowerCount(nextCount);
            }}
          />
        )}
        {showSignInPrompt && (
          // Anonymous CTA. The sign-in route doesn't currently honor
          // a redirect param; once it does we can pass the profile
          // path through and land them back here. For now Google OAuth
          // bounces home and the user re-navigates manually — a small
          // friction we'll fix when the redirect param lands.
          <Link
            to="/sign-in"
            className="btn-primary inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-2xl px-5 text-xs"
          >
            Sign in to follow
          </Link>
        )}
      </header>

      <section>
        <h2 className="eyebrow mb-3">Published packs · {packs.length}</h2>
        {packs.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[var(--line)] p-6 text-center text-xs text-[var(--text-dim)]">
            No published packs yet.
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {packs.map((p) => (
              <li key={p.id}>
                <Link
                  to="/u/$username/$slug"
                  params={{ username: user.username, slug: p.slug }}
                  className="panel flex h-full items-center gap-4 rounded-3xl p-4 no-underline hover:border-[var(--line-strong)]"
                >
                  <div className="w-24 shrink-0">
                    <Booster
                      name={p.name}
                      slug={p.slug}
                      genreTags={p.genreTags}
                      coverImageUrl={p.coverImageUrl}
                      series={`@${user.username}`}
                      meta={`${p.bookCount}`}
                    />
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <p className="display text-lg font-bold text-[var(--text)]">
                      {p.name}
                    </p>
                    <p className="text-xs text-[var(--text-dim)]">
                      {p.bookCount} books
                      {p.genreTags.length > 0 && (
                        <> · {p.genreTags.join(", ")}</>
                      )}
                    </p>
                    {p.description && (
                      <p className="line-clamp-2 text-xs text-[var(--text-dim)]">
                        {p.description}
                      </p>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
