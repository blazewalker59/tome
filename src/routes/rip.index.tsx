import { useMemo, useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import type { PanInfo } from "motion/react";
import type { PackSummary } from "@/server/collection";
import type { PublicPackSummary } from "@/server/user-packs";
import { getRipPacksFn, getShardBalanceFn } from "@/server/collection";
import { listPublicPacksFn } from "@/server/user-packs";
import { Booster, boosterTitle } from "@/components/Booster";
import { packGradient } from "@/lib/packs/gradient";

/**
 * /rip — rip hub.
 *
 * Top-level entry to the rip flow, structured as a hub of curated
 * sections rather than a single full-bleed carousel:
 *
 *   1. Editor's picks — swipe carousel of editorial packs. Tapping
 *      the centered pack navigates to `/rip/$slug` for the tear-open
 *      experience.
 *   2. Recently shared by community — same carousel mechanics, but
 *      every slot is a placeholder. No server fn exists yet for
 *      listing public user packs; the section is scaffolded with
 *      dashed tiles + a "start building" link to /packs/new so the
 *      design slot is real (and sized correctly) the day the data
 *      arrives. When that fn ships the slots-builder feeds real
 *      pack rows into PackCarousel and the placeholder branch is
 *      dropped.
 *
 * Both carousels share `PackCarousel` so swipe physics, tap-vs-pan
 * heuristics, peek-in framing, and pagination dots stay identical
 * across sections. Per-section concerns (active-pack metadata, CTA,
 * navigation target) are passed in as render/callback props.
 *
 * Public: anonymous users can browse both sections; auth is enforced
 * only at /rip/$slug when they try to actually open a pack. This
 * matches the "see what's available before signing up" product intent
 * without letting anons burn state.
 *
 * Editorial slot count is padded with placeholders to MIN_SLOTS so
 * the carousel's peek-in framing still reads when only one real pack
 * exists — common early in the app's life.
 */
export const Route = createFileRoute("/rip/")({
  loader: async () => {
    const [packs, shardInfo, communityPacks] = await Promise.all([
      getRipPacksFn(),
      getShardBalanceFn(),
      // Trending = 7-day rip count, re-derived on read (see fn doc).
      // Cap at 10 so the carousel stays scannable; the section is a
      // teaser into a future full Discover page, not a leaderboard.
      listPublicPacksFn({ data: { sort: "trending", limit: 10 } }),
    ]);
    return {
      packs,
      shards: shardInfo?.shards ?? null,
      communityPacks,
    };
  },
  component: RipPickerPage,
});

// Minimum slots the carousel renders. With < MIN_SLOTS packs we fill
// the tail with "coming soon" placeholders so the active pack always
// has a neighbor visible — the peek-in framing is the whole point of
// the carousel, and it falls apart with one item on a black stage.
const MIN_SLOTS = 3;

// Editorial slot: real packs from `getRipPacksFn`, padded with
// placeholders to MIN_SLOTS.
type EditorialSlot =
  { kind: "pack"; pack: PackSummary } | { kind: "placeholder"; id: string };

// Community slot: real public user packs, or placeholders when the
// section is empty. Carries the creator's username so the centered
// metadata can show "by @username" and link to the public pack page.
type CommunitySlot =
  | { kind: "pack"; pack: PublicPackSummary }
  | { kind: "placeholder"; id: string };

// Shared shape the carousel actually consumes — both editorial and
// community slots conform to this minimal contract. Per-section
// metadata renderers branch on `pack` vs `placeholder` and on the
// concrete pack shape via the parent's closure.
type Slot =
  | { kind: "pack"; pack: PackSummary | PublicPackSummary }
  | { kind: "placeholder"; id: string };

function RipPickerPage() {
  const { packs, shards, communityPacks } = Route.useLoaderData();
  const navigate = useNavigate();

  // Editorial slots = real packs + placeholders padded to MIN_SLOTS.
  // Stable ids on placeholders so motion layout effects have a key
  // to track.
  const editorialSlots = useMemo<Array<EditorialSlot>>(() => {
    const real = packs.map<EditorialSlot>((pack) => ({ kind: "pack", pack }));
    const padded = [...real];
    let i = 0;
    while (padded.length < MIN_SLOTS) {
      padded.push({ kind: "placeholder", id: `placeholder-${i++}` });
    }
    return padded;
  }, [packs]);

  // Community slots: real public packs when any exist, otherwise a
  // row of placeholders so the section still has a visible carousel
  // (matches the original "design slot is real" intent). When real
  // packs are present we still pad to MIN_SLOTS so a single pack
  // doesn't sit alone on the stage with no peek-in neighbours.
  const communitySlots = useMemo<Array<CommunitySlot>>(() => {
    if (communityPacks.length === 0) {
      return Array.from({ length: 5 }, (_, i) => ({
        kind: "placeholder",
        id: `community-${i}`,
      }));
    }
    const real = communityPacks.map<CommunitySlot>((pack) => ({
      kind: "pack",
      pack,
    }));
    const padded = [...real];
    let i = 0;
    while (padded.length < MIN_SLOTS) {
      padded.push({ kind: "placeholder", id: `community-pad-${i++}` });
    }
    return padded;
  }, [communityPacks]);

  return (
    // Hub layout: pinned to the viewport between header and bottom
    // nav (via `viewport-stage`) with an inner scroll container for
    // section content. Document-level scrolling was the original
    // approach but broke the mobile PWA layout — the fixed-position
    // bottom nav bar sat at body bottom rather than visible-viewport
    // bottom because the page exceeded the visible area, so users
    // had to scroll past content *and* nav. Pinning the page and
    // scrolling internally guarantees the nav stays anchored to the
    // device edge while the carousels remain reachable.
    <main className="viewport-stage">
      <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
        <div className="page-wrap space-y-8 px-4 pb-10 pt-6 sm:space-y-10 sm:pt-10">
          <header className="text-center">
            <p className="eyebrow">Series 1 · Boosters</p>
            <h1 className="display mt-2 text-3xl font-black text-[var(--text)] sm:text-5xl">
              Pick a booster.
            </h1>
            {shards !== null && (
              <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--panel)] px-3 py-1 font-mono text-xs text-[var(--text-dim)]">
                Balance
                <span className="tabular-nums text-[var(--text)]">
                  {shards}
                </span>
                <span className="gem gem-foil" aria-hidden />
                <span className="sr-only">shards</span>
              </p>
            )}
          </header>

          {/* ----- Editor's picks ----- */}
          <section aria-labelledby="rip-editorial-heading">
            <SectionHeading id="rip-editorial-heading" kicker="Curated by Tome">
              Editor&rsquo;s picks
            </SectionHeading>

            <PackCarousel
              slots={editorialSlots}
              // Tapping the active pack opens the tear-flow. Tapping a
              // neighbour just selects it (handled internally by
              // PackCarousel — this callback only fires on active taps).
              onActivate={(slot) => {
                if (slot.kind !== "pack") return;
                navigate({
                  to: "/rip/$slug",
                  params: { slug: slot.pack.slug },
                });
              }}
              renderMetadata={(slot) =>
                slot.kind === "pack" ? (
                  <>
                    <h3 className="display text-xl font-bold text-[var(--text)]">
                      {slot.pack.name}
                    </h3>
                    {slot.pack.description && (
                      <p className="mx-auto mt-2 max-w-xl text-sm text-[var(--text-dim)]">
                        {slot.pack.description}
                      </p>
                    )}
                    <p className="mt-2 font-mono text-xs text-[var(--text-dim)]">
                      {slot.pack.bookCount} cards in the pool · 5 per pack
                    </p>
                    <Link
                      to="/rip/$slug"
                      params={{ slug: slot.pack.slug }}
                      className="btn-primary mt-4 inline-flex w-full max-w-[320px] rounded-2xl px-8 text-sm sm:w-auto"
                    >
                      Open this booster
                    </Link>
                  </>
                ) : (
                  <p className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-dim)]">
                    More boosters coming soon
                  </p>
                )
              }
            />
          </section>

          {/* ----- Recently shared by community ----- */}
          <section aria-labelledby="rip-community-heading">
            <SectionHeading
              id="rip-community-heading"
              kicker={
                communityPacks.length === 0
                  ? "Coming soon"
                  : "Trending this week"
              }
            >
              Recently shared by community
            </SectionHeading>

            {/* Same carousel, smaller stage so it visually subordinates
            to editorial without losing the peek-in framing. When real
            community packs exist, tapping the centered tile opens the
            public pack page (`/u/$username/$slug`) — the rip flow
            from there mirrors editorial. The section's metadata
            renderer surfaces creator attribution + a "🔥 N rips" chip
            so the trending signal isn't invisible. */}
            <PackCarousel
              slots={communitySlots}
              stageHeight="clamp(300px, 44vh, 380px)"
              tileWidth="min(48vw, 180px)"
              onActivate={(slot) => {
                if (slot.kind !== "pack") return;
                // Only community slots have a `creator`; the type guard
                // narrows via the field's presence rather than a tag so
                // the carousel stays generic over both pack shapes.
                const pack = slot.pack;
                if (!("creator" in pack)) return;
                navigate({
                  to: "/u/$username/$slug",
                  params: { username: pack.creator.username, slug: pack.slug },
                });
              }}
              renderMetadata={(slot) => {
                if (slot.kind !== "pack") {
                  // Empty-state copy stays close to the placeholder
                  // tiles so the section reads as "nothing yet, but
                  // here's how to fill it".
                  return (
                    <p className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-dim)]">
                      Be the first to share a pack
                    </p>
                  );
                }
                const pack = slot.pack;
                // The community section only ever renders PublicPackSummary
                // shapes (or placeholders), so the `creator` field is
                // guaranteed when `kind === "pack"`. Editorial summaries
                // never reach this renderer.
                if (!("creator" in pack)) return null;
                return (
                  <>
                    <h3 className="display text-lg font-bold text-[var(--text)]">
                      {pack.name}
                    </h3>
                    <p className="mt-1 text-xs text-[var(--text-dim)]">
                      by{" "}
                      <Link
                        to="/u/$username"
                        params={{ username: pack.creator.username }}
                        className="font-medium text-[var(--text)] underline decoration-dotted underline-offset-2"
                      >
                        @{pack.creator.username}
                      </Link>
                      {pack.ripsThisWeek > 0 && (
                        <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-2 py-[1px] font-mono text-[11px] font-semibold text-[var(--on-accent)]">
                          {pack.ripsThisWeek} rip
                          {pack.ripsThisWeek === 1 ? "" : "s"} this week
                        </span>
                      )}
                    </p>
                    <p className="mt-2 font-mono text-xs text-[var(--text-dim)]">
                      {pack.bookCount} cards in the pool
                    </p>
                    <Link
                      to="/u/$username/$slug"
                      params={{
                        username: pack.creator.username,
                        slug: pack.slug,
                      }}
                      className="btn-primary mt-4 inline-flex w-full max-w-[320px] rounded-2xl px-8 text-sm sm:w-auto"
                    >
                      Open this booster
                    </Link>
                  </>
                );
              }}
            />

            <p className="mt-4 text-center text-xs text-[var(--text-dim)]">
              {communityPacks.length === 0
                ? "User-built packs will land here as creators publish them."
                : "More on the way."}{" "}
              Want to make one?{" "}
              <Link
                to="/packs/new"
                className="font-medium text-[var(--text)] underline decoration-dotted underline-offset-2"
              >
                Start building
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Section heading

/**
 * Shared heading style for hub sections. Kicker on top, big title
 * underneath. Mirrors the framing used elsewhere in the app (home
 * hero, library shelves) so the hub doesn't introduce a third text
 * vocabulary.
 */
function SectionHeading({
  id,
  kicker,
  children,
}: {
  id?: string;
  kicker?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-3 px-1 text-center sm:text-left">
      {kicker && <p className="eyebrow">{kicker}</p>}
      <h2
        id={id}
        className="display mt-2 text-xl font-bold text-[var(--text)] sm:text-2xl"
      >
        {children}
      </h2>
    </div>
  );
}

// ---------------------------------------------------------------------------
// PackCarousel
//
// Reusable swipeable carousel: peek-in framing, dot pagination,
// optional metadata strip below the active tile. Both the editorial
// and community sections render through this so swipe physics and
// visual language stay identical across the hub.
//
// Each instance owns its own activeIndex; sections are independent
// and don't share the swipe pointer. `onActivate` fires when the
// user taps the *centered* tile — neighbours just shift focus to
// themselves and never trigger activation. That keeps the gesture
// vocabulary simple: tap-to-select for off-center, tap-to-open for
// center.

interface PackCarouselProps {
  slots: Array<Slot>;
  /**
   * Called when the centered slot is tapped. Receives the slot so the
   * parent can branch on `kind` — placeholder taps are surfaced too,
   * but the editorial section ignores them (and community has no
   * activation target yet). If unset, taps on the centered tile are
   * a no-op.
   */
  onActivate?: (slot: Slot) => void;
  /**
   * Optional metadata block rendered below the carousel + dots.
   * Receives the currently centered slot so the consumer can branch
   * on real-pack vs placeholder. Editorial uses this for the
   * name/description/CTA; community omits it.
   */
  renderMetadata?: (slot: Slot) => React.ReactNode;
  /** CSS height for the carousel stage. Defaults to the editorial size. */
  stageHeight?: string;
  /** Per-tile width passed through to PackCarouselItem. */
  tileWidth?: string;
}

function PackCarousel({
  slots,
  onActivate,
  renderMetadata,
  stageHeight = "clamp(380px, 56vh, 480px)",
  tileWidth = "min(60vw, 220px)",
}: PackCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  function gotoDelta(delta: number) {
    const next = Math.max(0, Math.min(slots.length - 1, activeIndex + delta));
    setActiveIndex(next);
  }

  function handlePanEnd(_: unknown, info: PanInfo) {
    // Threshold-gated swipe navigation. Matches the feel of the
    // post-rip card reveal (same module uses the same thresholds) so
    // users get a consistent gesture vocabulary across the flow.
    const distance = Math.abs(info.offset.x) > 60;
    const velocity = Math.abs(info.velocity.x) > 400;
    if (distance || velocity) {
      gotoDelta(info.offset.x < 0 ? 1 : -1);
    }
  }

  const activeSlot = slots[activeIndex];

  return (
    <>
      {/* Stage. Fixed-height so the carousel composes with the rest
          of the page rather than swallowing the viewport. clamp keeps
          it readable on short phones without sprawling on tablets.
          `onPanEnd` handles swipe nav; motion's tap-vs-pan heuristic
          (~3px) lets small taps reach child buttons. Animation
          transforms live on `motion.div` (not `motion.button`) so
          `disabled` flipping mid-tap can't kill in-flight clicks.
          `touch-pan-y` (not `touch-none`) leaves vertical scrolling
          to the browser so users can scroll past the carousel to the
          next section. `touch-none` was correct on the old
          full-viewport layout but broke page scroll once /rip became
          a multi-section hub — vertical drags starting on the stage
          got eaten by motion's pan handler instead of scrolling the
          page, leaving the bottom-tab-overlapped content unreachable.
          `overflow-hidden` clips the absolutely-positioned off-center
          tiles whose `left: 50%` + negative-x transforms otherwise
          push past the viewport edge, letting the user pan the
          document horizontally. */}
      <motion.div
        className="relative flex items-center justify-center overflow-hidden touch-pan-y select-none"
        style={{ height: stageHeight }}
        onPanEnd={handlePanEnd}
      >
        <div className="relative h-full w-full">
          {slots.map((slot, idx) => (
            <PackCarouselItem
              key={slot.kind === "pack" ? slot.pack.id : slot.id}
              slot={slot}
              offset={idx - activeIndex}
              tileWidth={tileWidth}
              onClick={() => {
                if (idx === activeIndex) onActivate?.(slot);
                else setActiveIndex(idx);
              }}
            />
          ))}
        </div>
      </motion.div>

      {/* Pagination dots. Cheap orientation cue; rendered for any
          carousel with multiple slots — placeholders count too, since
          they're real swipeable destinations within the section. */}
      {slots.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-1.5">
          {slots.map((slot, idx) => (
            <button
              key={slot.kind === "pack" ? slot.pack.id : slot.id}
              type="button"
              aria-label={
                slot.kind === "pack"
                  ? `Go to ${slot.pack.name}`
                  : `Upcoming pack ${idx + 1}`
              }
              onClick={() => setActiveIndex(idx)}
              className={`h-1.5 rounded-full transition-all ${
                idx === activeIndex
                  ? "w-6 bg-[var(--accent)]"
                  : "w-1.5 bg-[var(--text-faint)]"
              }`}
            />
          ))}
        </div>
      )}

      {/* Optional metadata block — editorial uses it for name/CTA;
          community omits it. Rendered only when both a renderer and a
          slot exist so we don't paint an empty centered div. */}
      {renderMetadata && activeSlot && (
        <div className="mt-4 text-center">{renderMetadata(activeSlot)}</div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Carousel item

interface PackCarouselItemProps {
  slot: Slot;
  /** Position relative to active: 0 = center, -1 = one slot left, etc. */
  offset: number;
  /** CSS width for the tile. Driven by parent so different carousels
   *  can scale tiles independently while sharing all other physics. */
  tileWidth: string;
  onClick: () => void;
}

/**
 * A single pack in the carousel. Absolutely positioned in the stage;
 * scale/opacity/translate driven entirely by `offset` so the parent
 * just needs to swap the active index to animate the whole carousel
 * into its new configuration. Motion's spring on the `animate` target
 * produces the physics feel for the peek-in effect.
 *
 * We split animation from interactivity: an outer `motion.div` owns
 * the transform/opacity spring, and an inner plain `<button>` owns
 * the click. Mixing `motion.button` with a pan-enabled parent made
 * fast taps get swallowed as micro-pans; keeping them as separate
 * elements avoids that race and also sidesteps the `disabled`-
 * attribute-flipping-mid-click issue on far-off slots.
 */
function PackCarouselItem({
  slot,
  offset,
  tileWidth,
  onClick,
}: PackCarouselItemProps) {
  // Neighboring packs sit ~55% of their own width away from center,
  // with aggressive scale falloff so 2+ steps away fade almost to
  // nothing. Keeps the composition readable at small screen widths
  // without the carousel sprawling.
  const abs = Math.abs(offset);
  const scale = abs === 0 ? 1 : abs === 1 ? 0.68 : abs === 2 ? 0.5 : 0.4;
  const opacity = abs === 0 ? 1 : abs === 1 ? 0.55 : abs === 2 ? 0.25 : 0;
  const x = `${offset * 55}%`;
  // Slight y-drop on off-center items so they read as "behind" the
  // active pack without needing a real 3D transform.
  const y = abs === 0 ? 0 : 8 * abs;
  // Far-off slots stop receiving pointer events so the scaled-down
  // packs on the edges don't intercept taps aimed at the center or
  // its direct neighbors.
  const interactive = abs <= 1;

  return (
    <motion.div
      className="absolute top-1/2 left-1/2"
      initial={false}
      animate={{
        x: `calc(-50% + ${x})`,
        y: `calc(-50% + ${y}px)`,
        scale,
        opacity,
        zIndex: 10 - abs,
      }}
      transition={{ type: "spring", stiffness: 260, damping: 28, mass: 0.9 }}
      style={{
        // Viewport-based width, not container-query units — the stage
        // isn't a container-query context so `cqw` collapses to 0 and
        // the pack renders at zero width (invisible tap target). This
        // was the "click does nothing" bug. Width is parent-supplied
        // so editorial and community can scale tiles independently.
        width: tileWidth,
        aspectRatio: "5 / 8.2",
        pointerEvents: interactive ? "auto" : "none",
      }}
    >
      <button
        type="button"
        onClick={onClick}
        aria-hidden={!interactive}
        tabIndex={interactive ? 0 : -1}
        className="block h-full w-full rounded-2xl"
      >
        {/* Inner wrapper carries the idle wobble loop. Only the active
            pack animates — off-center packs stay still so the stage
            reads as "this is the one that's live", and the whole
            carousel doesn't jitter when neighbors are visible.
            Matches the wobble on /rip/$slug's idle pack (same rotate
            amplitude, period, and easing) so the visual handoff from
            picker → opener is seamless. Kept as a separate
            motion.div from the outer positioning spring so the two
            animations don't fight. */}
        <motion.div
          className="h-full w-full"
          animate={
            abs === 0
              ? { rotate: [-2, 2, -2], y: [0, -4, 0] }
              : { rotate: 0, y: 0 }
          }
          transition={
            abs === 0
              ? { duration: 4, repeat: Infinity, ease: "easeInOut" }
              : { duration: 0.3 }
          }
        >
          {slot.kind === "pack" ? (
            <PackPreview pack={slot.pack} active={abs === 0} />
          ) : (
            <PackPlaceholder />
          )}
        </motion.div>
      </button>
    </motion.div>
  );
}

/**
 * Sealed booster preview. Accepts both editorial (`PackSummary`) and
 * community (`PublicPackSummary`) shapes via the fields they share. The
 * centered booster is `live` (animated foil, pointer tilt); neighbours stay
 * still so the stage reads as "this is the one".
 */
function PackPreview({
  pack,
  active,
}: {
  pack: Pick<
    PackSummary,
    | "slug"
    | "name"
    | "bookCount"
    | "coverImageUrl"
    | "genreTags"
    | "previewCovers"
  > & { creator?: { username: string } };
  active: boolean;
}) {
  return (
    <div className="relative h-full w-full">
      {active && (
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-[18%] -z-10 rounded-full blur-2xl"
          style={{
            background: `radial-gradient(closest-side, ${packGradient(pack.slug, pack.genreTags).glowColor}, transparent)`,
          }}
        />
      )}
      <Booster
        name={boosterTitle(pack.name)}
        slug={pack.slug}
        genreTags={pack.genreTags}
        covers={pack.previewCovers}
        coverImageUrl={pack.coverImageUrl}
        series={
          pack.creator
            ? `Community · @${pack.creator.username}`
            : "Tome · Series 1"
        }
        meta={`${pack.bookCount} card pool`}
        price="5 cards"
        live={active}
        className="h-full w-full"
      />
    </div>
  );
}

/**
 * Placeholder slot — fills the carousel to MIN_SLOTS so the peek-in
 * framing still reads with a single real pack.
 */
function PackPlaceholder() {
  return (
    <div className="flex h-full w-full items-center justify-center rounded-2xl border-2 border-dashed border-[var(--line-strong)] bg-[var(--surface-muted)] text-center text-[var(--text-faint)]">
      <p className="px-4 font-mono text-[11px] uppercase tracking-[0.12em]">
        Coming soon
      </p>
    </div>
  );
}
