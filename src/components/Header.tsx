import { useEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { LogIn, LogOut, Package, ShieldCheck, User } from "lucide-react";
import { signOut, useAuth, useIsAdmin } from "@/lib/auth/hooks";
import { getShardBalanceFn } from "@/server/collection";

/**
 * Top app bar.
 *
 * Mobile (< sm): the Tome mark on the left, shard balance + account button
 * on the right. Primary navigation lives in the floating bottom tab bar
 * (see `BottomTabs`) so the top bar stays spare.
 *
 * Desktop (≥ sm): adds the pill nav (Home · Rip · Binder · Feed).
 *
 * Auth: while the session is loading we reserve the account button's
 * footprint so a signed-in user never sees a "Sign in" flash.
 */
export default function Header() {
  // Publish the header's rendered height to CSS as `--header-h` so
  // sticky elements below (e.g. the collection toolbar) can pin flush
  // to the header's bottom edge without hardcoding a pixel value.
  // The header's height varies with safe-area insets and viewport size
  // (mobile py-2 vs desktop py-4), so a static `top-[64px]` on child
  // stickies leaves a visible sliver where scrolling cards show
  // through. ResizeObserver keeps it accurate across rotations and
  // breakpoint changes.
  const headerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const sync = () => {
      document.documentElement.style.setProperty(
        "--header-h",
        `${el.offsetHeight}px`,
      );
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-50 border-b border-[var(--line)] bg-[var(--header-bg)] px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl"
    >
      <nav
        aria-label="Main"
        className="page-wrap flex items-center gap-3 py-2.5 sm:gap-6 sm:py-3.5"
      >
        <Link
          to="/"
          aria-label="Tome — home"
          className="inline-flex items-center gap-2.5 rounded-xl text-[var(--text)] no-underline"
        >
          <Logo />
        </Link>

        {/* Desktop-only pill nav; phones use the bottom tab bar. */}
        <div className="hidden items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--panel)] p-1 text-sm sm:flex">
          {[
            { to: "/", label: "Home" },
            { to: "/daily", label: "Daily" },
            { to: "/rip", label: "Rip" },
            { to: "/library/collection", label: "Binder" },
            { to: "/feed", label: "Feed" },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to as never}
              className="nav-link"
              activeOptions={{ exact: item.to === "/" }}
              activeProps={{ className: "nav-link is-active" }}
            >
              {item.label}
            </Link>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <ShardPill />
          <AccountSlot />
        </div>
      </nav>
    </header>
  );
}

/**
 * The Tome mark: the same tilted holo card + open book as `public/favicon.svg`
 * (minus the night tile, since the header already sits on it), then the
 * Unbounded wordmark.
 */
export function Logo() {
  return (
    <>
      <span
        aria-hidden
        className="inline-flex h-7 w-5 -rotate-[10deg] items-center justify-center rounded-[5px] bg-[image:var(--holo)] shadow-[0_0_18px_rgba(183,140,255,0.55)]"
      >
        <svg viewBox="160 204 192 120" className="w-[16px]">
          <path
            d="M248 318C222 300 194 294 166 298V212C194 208 222 214 248 232Z"
            fill="#0a0a12"
          />
          <path
            d="M264 318C290 300 318 294 346 298V212C318 208 290 214 264 232Z"
            fill="#0a0a12"
          />
        </svg>
      </span>
      <span className="font-[family-name:var(--font-display)] text-xl font-black tracking-[-0.03em]">
        TOME
      </span>
    </>
  );
}

/**
 * Shard balance chip for signed-in users. Refetched whenever the path
 * changes, so it settles to the new balance after a rip or a reading
 * grant without any cross-component plumbing.
 */
function ShardPill() {
  const { status } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [shards, setShards] = useState<number | null>(null);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    void getShardBalanceFn()
      .then((res) => {
        if (!cancelled) setShards(res?.shards ?? 0);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [status, pathname]);

  if (status !== "authenticated" || shards === null) return null;
  return (
    <Link
      to="/library/reading"
      title="Shards — earn more by reading"
      className="inline-flex min-h-9 items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--panel)] px-3 font-mono text-sm tabular-nums text-[var(--text)] no-underline hover:border-[var(--line-strong)]"
    >
      <span aria-hidden className="gem gem-foil" />
      {shards}
      <span className="sr-only">shards</span>
    </Link>
  );
}

function AccountSlot() {
  const { status, user } = useAuth();
  const isAdmin = useIsAdmin();

  if (status === "loading") {
    // Reserve the circular footprint of the final button so the layout
    // doesn't jump when auth resolves.
    return <span className="h-10 w-10" aria-hidden />;
  }

  if (status === "anonymous") {
    return <AccountMenu isAdmin={false} />;
  }

  const label = user?.displayName ?? user?.name ?? user?.email ?? "Signed in";
  const initial = label.trim().charAt(0).toUpperCase() || "?";
  const avatarUrl = user?.avatarUrl ?? user?.image ?? undefined;

  return (
    <AccountMenu
      label={label}
      email={user?.email ?? null}
      initial={initial}
      avatarUrl={avatarUrl}
      isAdmin={isAdmin === true}
    />
  );
}

/**
 * Single account dropdown used for both anonymous and authenticated
 * states so the header has exactly one trailing control regardless of
 * auth. Contents differ:
 *
 *   - Anonymous: "Sign in" link.
 *   - Authenticated: profile header block, (optional) Admin shortcut,
 *     My packs, Sign out.
 *
 * Keyboard / a11y:
 *   - Button has `aria-haspopup="menu"` and `aria-expanded`.
 *   - Escape closes and returns focus to the button.
 *   - Outside clicks close.
 */
function AccountMenu({
  label,
  email,
  initial,
  avatarUrl,
  isAdmin,
}: {
  label?: string;
  email?: string | null;
  initial?: string;
  avatarUrl?: string | undefined;
  isAdmin: boolean;
}) {
  const authed = Boolean(label);
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Shards are fetched lazily the first time the menu opens for an
  // authed user — they aren't header chrome so there's no reason to
  // pay for the query on every page load. `null` means "not fetched
  // yet" so we can distinguish from "fetched and is zero". Cached
  // across subsequent opens in the same session; a rip will usually
  // navigate or trigger a re-render that remounts this anyway.
  const [shards, setShards] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !authed || shards !== null) return;
    let cancelled = false;
    void getShardBalanceFn().then((res) => {
      if (cancelled) return;
      setShards(res?.shards ?? 0);
    });
    return () => {
      cancelled = true;
    };
  }, [open, authed, shards]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onClick(e: MouseEvent) {
      const t = e.target as Node;
      if (buttonRef.current?.contains(t) || menuRef.current?.contains(t))
        return;
      setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const buttonLabel = authed ? `Account menu for ${label}` : "Account menu";

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={buttonLabel}
        title={authed ? label : "Account"}
        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--panel)] text-[var(--text)] hover:border-[var(--line-strong)]"
      >
        {authed && avatarUrl ? (
          <img
            src={avatarUrl}
            alt=""
            className="h-7 w-7 rounded-full object-cover"
            referrerPolicy="no-referrer"
          />
        ) : authed ? (
          <span className="grid h-8 w-8 place-items-center rounded-full bg-[image:var(--ember)] font-[family-name:var(--font-display)] text-xs font-black text-[var(--bg)]">
            {initial}
          </span>
        ) : (
          <User aria-hidden className="h-4 w-4" />
        )}
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Account"
          // Solid --bg rather than the translucent --header-bg
          // because the dropdown extends past the sticky header's box
          // and so can't inherit its backdrop blur. Mobile Safari in
          // particular drops backdrop-filter on descendants that escape
          // the filtered ancestor's bounds, so any alpha here would
          // show the page scrolling through.
          className="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-[var(--line-strong)] bg-[var(--panel)] shadow-xl"
        >
          {authed && (
            <div className="border-b border-[var(--line)] px-4 py-3">
              <p className="truncate text-sm font-semibold text-[var(--text)]">
                {label}
              </p>
              {email && email !== label && (
                <p className="mt-0.5 truncate text-xs text-[var(--text-dim)]">
                  {email}
                </p>
              )}
              {/* Shards live in the profile block: they're a per-user
                  stat, not navigation, and the block already has the
                  right visual weight for a compact stat line. The
                  number fades in once the lazy fetch resolves — a
                  dash placeholder avoids the "0 → real value" flash
                  for users with any balance. */}
              <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--text-dim)]">
                <span aria-hidden className="gem gem-foil" />
                <span className="tabular-nums text-[var(--text)]">
                  {shards === null ? "—" : shards}
                </span>
                <span>shards</span>
              </p>
            </div>
          )}

          {authed && isAdmin && (
            <Link
              to="/admin"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 border-b border-[var(--line)] px-4 py-3 text-sm font-semibold text-[var(--text)] no-underline hover:bg-[var(--link-bg-hover)]"
            >
              <ShieldCheck
                aria-hidden
                className="h-4 w-4 text-[var(--accent)]"
              />
              <span>Admin</span>
            </Link>
          )}

          {authed && (
            <Link
              to="/packs"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 border-b border-[var(--line)] px-4 py-3 text-sm font-semibold text-[var(--text)] no-underline hover:bg-[var(--link-bg-hover)]"
            >
              <Package aria-hidden className="h-4 w-4 text-[var(--accent)]" />
              <span>My packs</span>
            </Link>
          )}

          {/* "Reading list" used to live here as its own dropdown
              shortcut; the reading log is now a tab inside /library
              reachable from the main-nav "Library" link, so a
              dedicated dropdown entry duplicates the discovery and
              is omitted. */}

          {authed ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                void signOut();
              }}
              className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-[var(--text-dim)] hover:bg-[var(--link-bg-hover)] hover:text-[var(--text)]"
            >
              <LogOut aria-hidden className="h-4 w-4" />
              <span>Sign out</span>
            </button>
          ) : (
            <Link
              to="/sign-in"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-4 py-3 text-sm font-semibold text-[var(--text)] no-underline hover:bg-[var(--link-bg-hover)]"
            >
              <LogIn aria-hidden className="h-4 w-4 text-[var(--accent)]" />
              <span>Sign in</span>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
