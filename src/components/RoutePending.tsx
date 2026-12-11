/**
 * Default pending UI for route loaders (wired in router.tsx). Only shown
 * once a navigation has been pending for `defaultPendingMs`, so fast
 * transitions never flash it. Skeleton shapes echo a booster and a row of
 * cards; the shimmer stops under reduced motion (see `.skeleton`).
 */
export function RoutePending() {
  return (
    <main
      className="page-wrap px-4 py-10 sm:py-14"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">Loading…</span>
      <div aria-hidden className="space-y-6">
        <div className="skeleton h-4 w-32 rounded-full" />
        <div className="skeleton h-12 w-3/4 max-w-xl rounded-2xl" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <div
              key={i}
              className={`skeleton aspect-[63/88] rounded-[1.1rem] ${i > 1 ? "hidden sm:block" : ""} ${i > 3 ? "sm:hidden lg:block" : ""}`}
            />
          ))}
        </div>
      </div>
    </main>
  );
}
