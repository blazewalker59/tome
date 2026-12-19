import { useLayoutEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { LayoutGrid, Puzzle, Sparkles } from "lucide-react";
import { usePackCount } from "@/lib/packs/pack-count";

/**
 * Mobile-only bottom tab bar: a floating pill with five 52px targets
 * (Play · Packs · Binder), Packs raised in volt at the centre.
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
  const navRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el) return;
    // Skip on desktop where the nav is display:none'd via `sm:hidden`.
    // Desktop CSS already zeroes out `--chrome-bottom`; we don't want to
    // stomp that with a bogus measurement.
    const root = document.documentElement;

    const publish = () => {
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
  }, []);

  return (
    // The <nav> is a transparent full-width strip; the visible bar is the
    // floating pill inside it. Measuring the strip (padding included) is
    // what keeps --chrome-bottom honest about the space it occupies.
    <nav
      ref={navRef}
      aria-label="Primary"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 px-3 pb-[calc(0.6rem+env(safe-area-inset-bottom))] pt-2 sm:hidden"
    >
      <ul className="pointer-events-auto mx-auto grid max-w-[340px] grid-cols-3 items-center gap-1.5 rounded-[24px] border border-[var(--line-strong)] bg-[rgba(20,20,31,0.94)] p-1.5 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl">
        <Tab
          to="/"
          label="Play"
          exact
          icon={<Puzzle aria-hidden className="h-5 w-5" />}
        />
        {/* Packs is the raised volt centre: the daily payoff. */}
        <Tab
          to="/packs"
          label="Packs"
          rip
          badge={packs}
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
  rip = false,
  exact = false,
}: {
  to: string;
  label: string;
  icon: React.ReactNode;
  badge?: number | null;
  rip?: boolean;
  exact?: boolean;
}) {
  const base = rip ? "bottom-tab is-rip" : "bottom-tab";
  return (
    <li>
      <Link
        to={to as never}
        className={base}
        activeOptions={{ exact }}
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
