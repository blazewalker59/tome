import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { PackOpening } from "@/components/packs/PackOpening";
import { lookFor } from "@/lib/packs/palette";
import { listPacksFn, openPackFn } from "@/server/packs";

/**
 * /packs/$id?set=<slug> — open a pack. Earned daily/puzzle packs are opened
 * from the set you picked on /packs; bonus packs know their set. The server
 * rolls and records the cards when the page loads (never trusting a client
 * roll); the tear-open and reveal are the ceremony on top. Reloading an
 * opened pack replays the same cards.
 */
export const Route = createFileRoute("/packs/$id")({
  validateSearch: (s: Record<string, unknown>): { set?: string } =>
    typeof s.set === "string" && /^[a-z-]{2,40}$/.test(s.set)
      ? { set: s.set }
      : {},
  loaderDeps: ({ search }) => ({ set: search.set }),
  loader: async ({ params, deps }) => {
    try {
      const pack = await openPackFn({
        data: { id: params.id, set: deps.set ?? null },
      });
      const rest = await listPacksFn();
      return { pack, more: rest.packs.length > 0 };
    } catch {
      // Unknown pack, or a pick-a-set pack opened without a set.
      throw redirect({ to: "/packs" });
    }
  },
  component: OpenPackPage,
});

function OpenPackPage() {
  const { pack, more } = Route.useLoaderData();
  const navigate = useNavigate();
  return (
    <main className="viewport-stage">
      <PackOpening
        key={pack.id}
        cards={pack.cards}
        look={
          pack.kind === "first_edition"
            ? "first_edition"
            : lookFor(pack.setSlug)
        }
        title={
          pack.kind === "first_edition"
            ? "First Edition"
            : (pack.setName ?? "Starter")
        }
        setSlug={pack.setSlug}
        next={
          more
            ? {
                label: "Open another pack",
                onClick: () => void navigate({ to: "/packs" }),
              }
            : undefined
        }
      />
    </main>
  );
}
