import { useEffect, useRef, useState } from "react";
import {
  Link,
  createFileRoute,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { PackLook } from "@/lib/packs/palette";
import type { PacksView } from "@/server/impl/packs";
import type { Renderer } from "@/lib/packs/opening";
import { lookFor } from "@/lib/packs/palette";
import { OddsSheet } from "@/components/packs/OddsSheet";
import { INITIAL } from "@/lib/packs/opening";
import { secondsUntilNextDay } from "@/lib/puzzle/schedule";
import { Pack3D, hasWarmPack } from "@/components/packs/Pack3D";
import { PackCss } from "@/components/packs/PackCss";
import {
  cachedRenderer,
  demoteRenderer,
  pickRenderer,
} from "@/components/packs/renderer";
import { useReducedMotionPref } from "@/lib/ui/holo-tilt";
import { haptic } from "@/lib/ui/haptics";
import { listPacksFn } from "@/server/packs";

/**
 * /packs — your waiting packs, shown as the packs themselves: the same live
 * 3D booster as the opening (or the CSS pack where 3D doesn't run), on the
 * same stage. Earned daily and puzzle packs are opened from a set you pick:
 * swipe through the five starter sets and open the one you want. Bonus
 * packs from set milestones come with their set. The pack you tap carries
 * straight into the opening.
 */

/** Every pack holds five (the opening redraws if a pull came up short). */
const PACK_SIZE = 5;

export const Route = createFileRoute("/packs/")({
  loader: async () => {
    try {
      return { view: await listPacksFn() };
    } catch {
      throw redirect({ to: "/sign-in", search: { redirect: "/packs" } });
    }
  },
  component: PacksPage,
});

function useCountdown(): string {
  const [s, setS] = useState(() => secondsUntilNextDay());
  useEffect(() => {
    const t = setInterval(() => setS(secondsUntilNextDay()), 30_000);
    return () => clearInterval(t);
  }, []);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function PacksPage() {
  const { view } = Route.useLoaderData();
  const next = useCountdown();
  const items = shelfItems(view);
  if (items.length === 0) return <AllOpened next={next} />;
  return <Shelf items={items} waiting={view.packs.length} next={next} />;
}

interface ShelfItem {
  key: string;
  packId: string;
  look: PackLook;
  /** Printed on the pack. */
  title: string;
  /** Set to open from (null for First Edition / preset packs). */
  chooseSet: string | null;
  setSlug: string | null;
  floor: "foil" | "holo" | "mythic";
  note: string;
}

/**
 * Carousel entries: one per starter set while you have a pick-a-set pack
 * (they all open the same earned pack), then any bonus / First Edition
 * packs, which come with their contents decided.
 */
function shelfItems(view: PacksView): Array<ShelfItem> {
  const out: Array<ShelfItem> = [];
  const pick = view.packs.find(
    (p) => p.setSlug === null && (p.kind === "daily" || p.kind === "puzzle"),
  );
  if (pick)
    for (const s of view.sets)
      out.push({
        key: `pick:${s.slug}`,
        packId: pick.id,
        look: lookFor(s.slug),
        title: s.name,
        chooseSet: s.slug,
        setSlug: s.slug,
        floor: "foil",
        note: s.pitch,
      });
  for (const p of view.packs) {
    if (p.kind === "first_edition")
      out.push({
        key: p.id,
        packId: p.id,
        look: "first_edition",
        title: "First Edition",
        chooseSet: null,
        setSlug: null,
        floor: "foil",
        note: "Five of your own books, every one Foil or better.",
      });
    else if (p.kind === "reward" && p.setSlug) {
      const s = view.sets.find((x) => x.slug === p.setSlug);
      const floor = p.hitFloor ?? "foil";
      out.push({
        key: p.id,
        packId: p.id,
        look: lookFor(p.setSlug),
        title: s?.name ?? "Bonus",
        chooseSet: null,
        setSlug: p.setSlug,
        floor,
        note: `Bonus pack for your ${s?.name ?? ""} progress${floor === "mythic" ? ": Mythic guaranteed" : floor === "holo" ? ": Holo guaranteed" : ""}.`,
      });
    }
  }
  return out;
}

function Shelf({
  items,
  waiting,
  next,
}: {
  items: Array<ShelfItem>;
  waiting: number;
  next: string;
}) {
  const navigate = useNavigate();
  const reduceMotion = useReducedMotionPref();
  const [i, setI] = useState(0);
  const [dir, setDir] = useState<-1 | 1>(1);
  const [renderer, setRenderer] = useState<Renderer | null>(() =>
    cachedRenderer(),
  );
  const [glReady, setGlReady] = useState(() => hasWarmPack());
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    setRenderer(reduceMotion ? "css" : pickRenderer());
  }, [reduceMotion]);
  // The 3D pack has a few seconds to show up before the CSS pack takes over.
  useEffect(() => {
    if (renderer !== "webgl" || glReady) return;
    const t = window.setTimeout(() => setRenderer("css"), 6000);
    return () => window.clearTimeout(t);
  }, [renderer, glReady]);

  const [odds, setOdds] = useState(false);
  const idx = Math.min(i, items.length - 1);
  const item = items[idx]!;
  const n = items.length;

  function go(d: -1 | 1) {
    if (n < 2) return;
    setDir(d);
    setI((idx + d + n) % n);
  }
  function open() {
    if (opening) return;
    setOpening(true);
    void navigate({
      to: "/packs/$id",
      params: { id: item.packId },
      search: item.chooseSet ? { set: item.chooseSet } : {},
    });
  }

  // CSS pack: the page handles tap and swipe itself.
  const press = useRef<{ x: number; y: number; t: number } | null>(null);
  function onDown(e: ReactPointerEvent) {
    press.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  }
  function onUp(e: ReactPointerEvent) {
    const p = press.current;
    press.current = null;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      haptic(5);
      go(dx < 0 ? 1 : -1);
    } else if (Math.hypot(dx, dy) < 12 && e.timeStamp - p.t < 500) open();
  }

  const label = `${waiting} to open${item.chooseSet ? " · pick a set" : item.look === "first_edition" ? "" : " · bonus"}`;
  const css = renderer === "css" || (renderer === "webgl" && !glReady);

  return (
    <main className="viewport-stage">
      <div className="relative flex min-h-0 flex-1 flex-col items-center overflow-hidden px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {/* Same three bands as the opening, so the pack never moves. */}
        <div className="relative z-10 flex h-14 items-center justify-center text-center">
          <div aria-live="polite">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]">
              {label}
            </p>
            <p className="mt-0.5 max-w-[20rem] truncate text-[12px] text-[var(--text-faint)]">
              {item.note}
            </p>
          </div>
        </div>

        <div
          className="card-stage relative z-10"
          data-renderer={renderer ?? "pending"}
        >
          {css && (
            <div
              className="absolute inset-0 touch-none"
              onPointerDown={onDown}
              onPointerUp={onUp}
              onPointerCancel={() => (press.current = null)}
              role={renderer === "css" ? "button" : undefined}
              tabIndex={renderer === "css" ? 0 : -1}
              aria-label={
                renderer === "css" ? `Open ${item.title} pack` : undefined
              }
              onKeyDown={(e) => {
                if (renderer !== "css") return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  open();
                } else if (e.key === "ArrowRight") go(1);
                else if (e.key === "ArrowLeft") go(-1);
              }}
            >
              <AnimatePresence initial={false} custom={dir} mode="popLayout">
                <motion.div
                  key={item.key}
                  className="absolute inset-0"
                  custom={dir}
                  variants={{
                    enter: (d: number) => ({
                      x: reduceMotion ? 0 : d * 320,
                      opacity: 0,
                    }),
                    center: { x: 0, opacity: 1 },
                    exit: (d: number) => ({
                      x: reduceMotion ? 0 : d * -320,
                      opacity: 0,
                    }),
                  }}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ type: "spring", stiffness: 320, damping: 32 }}
                >
                  <PackCss
                    kind={item.look}
                    title={item.title}
                    count={PACK_SIZE}
                    state={INITIAL}
                    dispatch={() => {}}
                    reduceMotion={reduceMotion}
                    poster
                    showcase={renderer === "css"}
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          )}
          {renderer === "webgl" && (
            <Pack3D
              mode="landing"
              kind={item.look}
              title={item.title}
              count={PACK_SIZE}
              label={`Open ${item.title} pack`}
              swipeDir={dir}
              onSwipe={go}
              onTap={open}
              onReady={() => setGlReady(true)}
              onFail={(r) => {
                demoteRenderer(r);
                setRenderer("css");
              }}
            />
          )}
          {n > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous pack"
                onClick={() => go(-1)}
                className="absolute left-0 top-1/2 z-20 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-[var(--line)] bg-[var(--panel)]/70 text-[var(--text-dim)] backdrop-blur"
              >
                <ChevronLeft aria-hidden className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next pack"
                onClick={() => go(1)}
                className="absolute right-0 top-1/2 z-20 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-[var(--line)] bg-[var(--panel)]/70 text-[var(--text-dim)] backdrop-blur"
              >
                <ChevronRight aria-hidden className="h-4 w-4" />
              </button>
            </>
          )}
        </div>

        <div className="relative z-10 flex h-[124px] w-full flex-col items-center justify-end gap-2.5">
          {n > 1 && (
            <div
              className="flex items-center gap-1.5"
              role="tablist"
              aria-label="Waiting packs"
            >
              {items.map((p, k) => (
                <button
                  key={p.key}
                  type="button"
                  role="tab"
                  aria-selected={k === idx}
                  aria-label={`${p.title} pack`}
                  onClick={() => k !== idx && go(k > idx ? 1 : -1)}
                  className="grid h-6 w-6 place-items-center"
                >
                  <span
                    className={`block h-1.5 rounded-full transition-all ${k === idx ? "w-5 bg-[var(--accent)]" : "w-1.5 bg-[var(--line)]"}`}
                  />
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={open}
            disabled={opening}
            className="btn-primary w-full max-w-[320px] rounded-2xl px-8 text-sm"
          >
            {opening ? "Opening…" : `Open ${item.title} pack`}
          </button>
          <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-faint)]">
            {item.setSlug && (
              <Link
                to="/sets/$slug"
                params={{ slug: item.setSlug }}
                className="min-h-[28px] content-center text-[var(--accent)] no-underline"
              >
                What&rsquo;s inside
              </Link>
            )}
            <button
              type="button"
              onClick={() => setOdds(true)}
              className="min-h-[28px] uppercase tracking-[0.14em] text-[var(--text-dim)]"
            >
              Odds
            </button>
            <span>Next free in {next}</span>
          </div>
        </div>
      </div>
      <OddsSheet
        open={odds}
        onClose={() => setOdds(false)}
        floor={item.floor}
      />
    </main>
  );
}

function AllOpened({ next }: { next: string }) {
  return (
    <main className="page-wrap px-4 pb-8 pt-5 text-center sm:pt-10">
      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]">
        Packs
      </p>
      <h1 className="display text-holo mt-1.5 text-[2rem] font-black leading-none sm:text-5xl">
        All opened
      </h1>
      <p className="mx-auto mt-2 max-w-[22rem] text-[15px] leading-snug text-[var(--text)]">
        A free pack every day, and one more for finishing the puzzle.
      </p>
      <div
        className="relative mx-auto mt-6 h-[340px] max-w-[240px] opacity-35 grayscale [container-type:size]"
        aria-hidden
      >
        <PackCss
          kind="classics"
          title="Tomorrow"
          count={PACK_SIZE}
          state={INITIAL}
          dispatch={() => {}}
          reduceMotion
          poster
        />
      </div>
      <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
        Next free pack in {next}
      </p>
      <Link
        to="/"
        className="btn-primary mt-3 inline-flex rounded-2xl px-6 text-sm no-underline"
      >
        Play today&rsquo;s puzzle
      </Link>
    </main>
  );
}
