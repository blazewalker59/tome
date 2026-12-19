import { useEffect, useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { signInWithGoogle, useAuth } from "@/lib/auth/hooks";

export const Route = createFileRoute("/sign-in")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === "string" && search.redirect.startsWith("/")
      ? { redirect: search.redirect }
      : {},
  component: SignInPage,
});

function SignInPage() {
  const { status } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { redirect } = Route.useSearch();

  // Already signed in: go where we were headed.
  useEffect(() => {
    if (status === "authenticated") void navigate({ to: redirect ?? "/" });
  }, [status, navigate, redirect]);

  async function handleGoogle() {
    setError(null);
    setPending(true);
    try {
      await signInWithGoogle(redirect ?? "/");
      // signInWithOAuth navigates away — we won't reach this line in practice.
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
      setPending(false);
    }
  }

  return (
    <main className="page-wrap flex min-h-[70vh] items-center justify-center px-4 py-10 sm:py-16">
      <div className="panel relative w-full max-w-md overflow-hidden rounded-3xl p-8 text-center sm:p-10">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(183,140,255,0.45),transparent)] blur-xl"
        />
        <span
          aria-hidden
          className="relative mx-auto block h-16 w-11 -rotate-[8deg] rounded-[10px] bg-[image:var(--holo)] shadow-[0_0_30px_rgba(183,140,255,0.6)]"
        />
        <p className="eyebrow relative mt-6">Welcome to Tome</p>
        <h1 className="display relative mt-3 text-3xl font-black text-[var(--text)]">
          Sign in to start collecting
        </h1>
        <p className="relative mt-3 text-sm leading-relaxed text-[var(--text-dim)]">
          Keep the books from today&rsquo;s puzzle, get a free pack every day
          (and one more for finishing the puzzle), and bring your reading
          history over from Hardcover.
        </p>

        <button
          type="button"
          onClick={handleGoogle}
          disabled={pending}
          className="btn-primary relative mt-8 w-full rounded-2xl px-6 text-sm"
        >
          <GoogleMark />
          {pending ? "Redirecting…" : "Continue with Google"}
        </button>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-[color:var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]"
          >
            {error}
          </p>
        )}

        <p className="relative mt-8 font-mono text-xs uppercase tracking-[0.12em]">
          <Link
            to="/"
            className="text-[var(--text-dim)] no-underline hover:text-[var(--text)]"
          >
            ← Back to home
          </Link>
        </p>
      </div>
    </main>
  );
}

/** Google "G" in its brand colors, on a white disc so it reads on volt. */
function GoogleMark() {
  return (
    <span
      aria-hidden
      className="grid h-6 w-6 place-items-center rounded-full bg-white"
    >
      <svg viewBox="0 0 48 48" className="h-4 w-4">
        <path
          fill="#FFC107"
          d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
        />
        <path
          fill="#FF3D00"
          d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
        />
        <path
          fill="#4CAF50"
          d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
        />
        <path
          fill="#1976D2"
          d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
        />
      </svg>
    </span>
  );
}
