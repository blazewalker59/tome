import { FINISHES_DESC, packOdds, pct } from "@/lib/cards/finish";
import { FINISH_STYLES } from "@/lib/cards/style";
import { Sheet } from "@/components/Sheet";

/**
 * Published odds, computed from the same tables the server rolls with
 * (`lib/cards/finish.ts`), so the numbers can't drift from reality.
 */
export function OddsTable({
  floor = "foil",
}: {
  floor?: "foil" | "holo" | "mythic";
}) {
  const o = packOdds(floor);
  return (
    <div>
      <table className="w-full text-left text-[13px]">
        <thead>
          <tr className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-faint)]">
            <th className="py-1.5 font-normal">Finish</th>
            <th className="py-1.5 text-right font-normal">Cards 1–4</th>
            <th className="py-1.5 text-right font-normal">Card 5</th>
            <th className="py-1.5 text-right font-normal">In a pack</th>
          </tr>
        </thead>
        <tbody>
          {FINISHES_DESC.map((f) => (
            <tr key={f} className="border-t border-[var(--line)]">
              <td className="py-2">
                <span className="inline-flex items-center gap-2 text-[var(--text)]">
                  <span
                    className={`${FINISH_STYLES[f].gem} !h-2.5 !w-2.5`}
                    aria-hidden
                  />
                  {FINISH_STYLES[f].label}
                </span>
              </td>
              <td className="py-2 text-right font-mono text-[var(--text-dim)]">
                {pct(o.perCard[f])}
              </td>
              <td className="py-2 text-right font-mono text-[var(--text-dim)]">
                {pct(o.hit[f])}
              </td>
              <td className="py-2 text-right font-mono text-[var(--text)]">
                {f === "standard" ? "—" : pct(o.atLeastOne[f])}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-[12px] leading-snug text-[var(--text-dim)]">
        Every pack holds 5 different books from one set, and card 5 is always
        Foil or better.{" "}
        {floor === "mythic"
          ? "This pack's card 5 is a guaranteed Mythic."
          : floor === "holo"
            ? "This pack's card 5 is Holo or better."
            : `A Mythic turns up in about 1 pack in ${o.oneMythicIn}.`}{" "}
        &ldquo;In a pack&rdquo; is the chance of at least one card of that
        finish or better.
      </p>
      <p className="mt-2 text-[12px] leading-snug text-[var(--text-dim)]">
        Pull a book you already own and your copy only gets better: a better
        finish replaces yours, otherwise it gains polish, and 3 polish raises it
        a tier (up to Holo).
      </p>
    </div>
  );
}

export function OddsSheet({
  open,
  onClose,
  floor = "foil",
}: {
  open: boolean;
  onClose: () => void;
  floor?: "foil" | "holo" | "mythic";
}) {
  return (
    <Sheet open={open} title="Pack odds" onClose={onClose}>
      <OddsTable floor={floor} />
    </Sheet>
  );
}
