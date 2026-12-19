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
import type { PackKind } from "@/db/schema";
import type { Renderer } from "@/lib/packs/opening";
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
 * /packs — what's waiting to be opened, shown as the packs themselves: the
 * same live 3D booster as the opening (or the CSS pack where 3D doesn't
 * run), on the same stage. Swipe between waiting packs; tap one (or the
 * button) and that very pack carries straight into the opening.
 */

export const PACK_LOOK: Record<
  PackKind,
  { genre: string; series: string; name: string }
> = {
  daily: { genre: "sci-fi", series: "Tome · Daily", name: "Daily" },
  puzzle: { genre: "literary", series: "Tome · Puzzle", name: "Puzzle" },
  first_edition: {
    genre: "nonfiction",
    series: "Your shelf",
    name: "First Edition",
  },
};

/** Every pack holds five (the opening redraws if a pull came up short). */
const PACK_SIZE = 5;

export const Route = createFileRoute("/packs/")({
  loader: async () => {
    try {
      return { packs: await listPacksFn() };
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
  const { packs } = Route.useLoaderData();
  const next = useCountdown();
  if (packs.length === 0) return <AllOpened next={next} />;
  return <Shelf packs={packs} next={next} />;
}

function Shelf({
  packs,
  next,
}: {
  packs: Array<{ id: string; kind: PackKind; label: string }>;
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

  const idx = Math.min(i, packs.length - 1);
  const pack = packs[idx]!;
  const look = PACK_LOOK[pack.kind];
  const n = packs.length;

  function go(d: -1 | 1) {
    if (n < 2) return;
    setDir(d);
    setI((idx + d + n) % n);
  }
  function open() {
    if (opening) return;
    setOpening(true);
    void navigate({ to: "/packs/$id", params: { id: pack.id } });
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

  const label =
    n > 1
      ? `${look.name} pack · ${idx + 1} of ${n}`
      : `${look.name} pack · ${PACK_SIZE} cards`;
  const css = renderer === "css" || (renderer === "webgl" && !glReady);

  return (
    <main className="viewport-stage">
      <div className="relative flex min-h-0 flex-1 flex-col items-center overflow-hidden px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {/* Same three bands as the opening, so the pack never moves. */}
        <div className="relative z-10 flex h-14 items-center justify-center text-center">
          <p
            className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)]"
            aria-live="polite"
          >
            {label}
          </p>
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
                renderer === "css" ? `Open ${look.name} pack` : undefined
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
                  key={pack.id}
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
                    kind={pack.kind}
                    title={look.name}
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
              kind={pack.kind}
              title={look.name}
              count={PACK_SIZE}
              label={`Open ${look.name} pack`}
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
              {packs.map((p, k) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={k === idx}
                  aria-label={`${PACK_LOOK[p.kind].name} pack`}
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
            {opening ? "Opening…" : `Open ${look.name} pack`}
          </button>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-faint)]">
            {n > 1 ? "Swipe to browse · " : ""}Next free pack in {next}
          </p>
        </div>
      </div>
    </main>
  );
}

function AllOpened({ next }: { next: string }) {
  return (
    <main className="page-wrap px-4 pb-[calc(var(--chrome-bottom)+2rem)] pt-5 text-center sm:pt-10">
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
          kind="daily"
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
