import { useLayoutEffect, useRef } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { LayoutGrid, Puzzle, Sparkles } from "lucide-react";
import { usePackCount } from "@/lib/packs/pack-count";
import { useIsImmersive } from "@/lib/ui/immersive";

/**
 * Mobile-only bottom tab bar: a floating pill with five 52px targets
 * (Play · Packs · Binder). One active treatment for whichever tab is current;
 * Packs carries the unopened count as a badge. Steps aside during a game.
 * Hidden on `sm` and up, where the header carries the pill nav. Sits above
 * the iOS home indicator via env(safe-area-inset-bottom).
 *
 * The pill itself is near-opaque so page content scrolling beneath it
 * never competes with the labels; the strip around it is transparent and
 * click-through.
 *
 * Chrome-height contract: we measure the nav's rendered outer height
 * (content + safe-area padding) and publish it as `--chrome-bottom` on
 * <html>. Two things depend on that value:
 *   • `body { padding-bottom: var(--chrome-bottom) }` reserves space so
 *     scrollable pages don't end under the bar.
 *   • `.viewport-stage` uses it to compute its own height on pages that
 *     don't scroll.
 *
 * We MUST measure instead of hardcoding because of an iOS Safari /
 * standalone-PWA quirk: `env(safe-area-inset-bottom)` can resolve to 0
 * at first paint and only resolve to the real home-indicator height
 * after the layout viewport recomputes (e.g. after a scroll). On
 * fixed-height routes (home, packs) that recompute may never happen, so
 * any CSS math that assumes the inset resolves correctly at mount
 * leaves a visible gap between the nav and the device edge. The
 * ResizeObserver catches whatever value the browser eventually settles
 * on, as well as rotation/font-scaling changes.
 */
export default function BottomTabs() {
  const packs = usePackCount();
  const hidden = useIsImmersive();
  const navRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el) return;
    // Skip on desktop where the nav is display:none'd via `sm:hidden`.
    // Desktop CSS already zeroes out `--chrome-bottom`; we don't want to
    // stomp that with a bogus measurement.
    const root = document.documentElement;

    const publish = () => {
      // Stepped aside for a game: the game's dock owns the bottom edge.
      if (hidden) {
        root.style.setProperty("--chrome-bottom", "0px");
        return;
      }
      const h = el.getBoundingClientRect().height;
      if (h <= 0) {
        // Hidden (desktop) — clear so the CSS @media default wins.
        root.style.removeProperty("--chrome-bottom");
        return;
      }
      root.style.setProperty("--chrome-bottom", `${Math.ceil(h)}px`);
    };

    publish();

    const ro = new ResizeObserver(publish);
    ro.observe(el);

    // Also listen for viewport-level changes that don't resize the nav
    // itself but do change the safe-area inset (rotation, virtual
    // keyboard, PWA chrome transitions).
    window.addEventListener("resize", publish);
    window.addEventListener("orientationchange", publish);

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", publish);
      window.removeEventListener("orientationchange", publish);
      root.style.removeProperty("--chrome-bottom");
    };
  }, [hidden]);

  return (
    // The <nav> is a full-width strip that fades to the page background, so
    // content scrolling underneath dissolves before it reaches the floating
    // pill (no half-covered buttons peeking around it). Measuring the strip (padding included) is
    // what keeps --chrome-bottom honest about the space it occupies.
    <nav
      ref={navRef}
      aria-label="Primary"
      aria-hidden={hidden || undefined}
      inert={hidden || undefined}
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-50 bg-[linear-gradient(to_top,var(--bg)_62%,transparent)] px-3 pb-[calc(0.6rem+env(safe-area-inset-bottom))] pt-5 transition-transform duration-300 ease-out motion-reduce:transition-none sm:hidden ${
        hidden ? "translate-y-[140%]" : "translate-y-0"
      }`}
    >
      <ul className="pointer-events-auto mx-auto grid max-w-[340px] grid-cols-3 items-center gap-1.5 rounded-[24px] border border-[var(--line-strong)] bg-[rgba(20,20,31,0.94)] p-1.5 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl">
        <Tab
          to="/"
          label="Play"
          exact
          icon={<Puzzle aria-hidden className="h-5 w-5" />}
        />
        {/* Packs sits in the centre with its count badge; like every tab it
            only lights up when it's the screen you're on. */}
        <Tab
          to="/packs"
          label="Packs"
          badge={packs}
          also={["/sets"]}
          icon={<Sparkles aria-hidden className="h-5 w-5" />}
        />
        <Tab
          to="/binder"
          label="Binder"
          icon={<LayoutGrid aria-hidden className="h-5 w-5" />}
        />
      </ul>
    </nav>
  );
}

function Tab({
  to,
  label,
  icon,
  badge = null,
  exact = false,
  also = [],
}: {
  to: string;
  label: string;
  icon: React.ReactNode;
  badge?: number | null;
  exact?: boolean;
  /** Other path prefixes that belong to this tab (e.g. /sets under Packs). */
  also?: ReadonlyArray<string>;
}) {
  const path = useRouterState({ select: (r) => r.location.pathname });
  const base = also.some((p) => path.startsWith(p))
    ? "bottom-tab is-active"
    : "bottom-tab";
  return (
    <li>
      <Link
        to={to as never}
        className={base}
        activeOptions={{ exact, includeSearch: false }}
        activeProps={{ className: `${base} is-active` }}
      >
        <span className="relative">
          {icon}
          {badge ? (
            <span
              aria-label={`${badge} to open`}
              className="absolute -right-3 -top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[var(--bg)] px-1 font-mono text-[10px] font-bold text-[var(--accent)] ring-2 ring-[var(--accent)]"
            >
              {badge}
            </span>
          ) : null}
        </span>
        <span>{label}</span>
      </Link>
    </li>
  );
}
