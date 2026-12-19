import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { PackRip } from "@/components/cards/PackRip";
import { PACK_LOOK } from "@/routes/packs.index";
import { listPacksFn, openPackFn } from "@/server/packs";

/**
 * /packs/$id — open a pack. The server rolls and records the cards when the
 * page loads (never trusting a client roll); the tear-open and reveal are
 * the ceremony on top. Reloading an opened pack replays the same cards.
 */
export const Route = createFileRoute("/packs/$id")({
  loader: async ({ params }) => {
    try {
      const pack = await openPackFn({ data: { id: params.id } });
      const rest = await listPacksFn();
      return { pack, next: rest[0]?.id ?? null };
    } catch {
      throw redirect({ to: "/packs" });
    }
  },
  component: OpenPackPage,
});

function OpenPackPage() {
  const { pack, next } = Route.useLoaderData();
  const navigate = useNavigate();
  const look = PACK_LOOK[pack.kind];
  return (
    <main className="viewport-stage">
      <header className="px-4 pb-2 pt-3 text-center sm:pt-5">
        <p className="eyebrow">{pack.label}</p>
        {pack.kind === "first_edition" && (
          <p className="mt-1 text-xs text-[var(--text-dim)]">
            Five books from your Hardcover shelf, rarest first.
          </p>
        )}
      </header>
      <PackRip
        key={pack.id}
        cards={pack.cards}
        packName={look.name}
        packSlug={pack.kind}
        packGenreTags={[look.genre]}
        next={
          next
            ? {
                label: "Open the next pack",
                onClick: () =>
                  void navigate({ to: "/packs/$id", params: { id: next } }),
              }
            : undefined
        }
      />
    </main>
  );
}
