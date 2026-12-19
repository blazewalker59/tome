import { Link } from "@tanstack/react-router";
import { Logo } from "./Header";

/**
 * Desktop footer. Hidden on phones (the bottom tab bar is the chrome
 * there) and hidden whenever a full-screen `.viewport-stage` route is
 * mounted — see the `body:has(.viewport-stage)` rule in styles.css.
 */
export default function Footer() {
  const year = new Date().getUTCFullYear();

  return (
    <footer className="site-footer mt-24 hidden px-4 pb-14 pt-10 text-[var(--text-dim)] sm:block">
      <div className="page-wrap flex items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-2.5 text-[var(--text)]">
            <Logo />
          </span>
          <p className="m-0 font-mono text-xs">
            &copy; {year} · Play. Read. Collect. · Book data from Hardcover
          </p>
        </div>
        <nav aria-label="Footer" className="flex gap-5 text-sm">
          <Link
            to="/daily"
            className="text-[var(--text-dim)] no-underline hover:text-[var(--text)]"
          >
            Daily
          </Link>
          <Link
            to="/packs"
            className="text-[var(--text-dim)] no-underline hover:text-[var(--text)]"
          >
            Packs
          </Link>
          <Link
            to="/binder"
            className="text-[var(--text-dim)] no-underline hover:text-[var(--text)]"
          >
            Binder
          </Link>
        </nav>
      </div>
    </footer>
  );
}
