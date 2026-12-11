import { useEffect, useRef, useState } from "react";
import { packGradient } from "@/lib/packs/gradient";
import { useHoloTilt } from "@/lib/ui/holo-tilt";

export interface BoosterProps {
  name: string;
  slug?: string | null;
  genreTags?: ReadonlyArray<string> | null;
  /** Up to three cover URLs fanned across the pouch art. */
  covers?: ReadonlyArray<string | null | undefined>;
  /** Bespoke pack art; when set it replaces the cover fan. */
  coverImageUrl?: string | null;
  /** Small caps line above the name, e.g. "Tome · Series 1". */
  series?: string;
  /** Bottom-left meta, e.g. "5 cards". */
  meta?: string;
  /** Bottom-right price chip, e.g. "50 ◆". Omit to hide. */
  price?: string;
  /** Animate the holo and follow the pointer — the one hero booster. */
  live?: boolean;
  className?: string;
}

/**
 * A crimped foil booster pouch. Pure presentation — wrap it in a Link or
 * button at the call site. Scales with its container (`cqw` units), so the
 * same component renders a 120px tile and a 340px rip-stage hero.
 *
 * Decorative by default (`aria-hidden`); the wrapping control is expected
 * to carry the accessible name ("Open Modern Fantasy Starter").
 */
export function Booster({
  name,
  slug,
  genreTags,
  covers = [],
  coverImageUrl,
  series = "Tome · Series 1",
  meta = "5 cards",
  price,
  live = false,
  className = "w-full",
}: BoosterProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  useHoloTilt(ref, { maxTilt: 8, disabled: !live });
  const p = packGradient(slug, genreTags);
  const fan = covers.filter((c): c is string => Boolean(c)).slice(0, 3);
  // Bespoke pack art can be hosted somewhere that forbids cross-origin
  // embedding (production's Midjourney URLs answer with a same-origin CORP
  // header and never render). Fall back to the cover fan when it fails —
  // including a failure that happened before hydration, which React can't
  // report through onError, hence the `complete && !naturalWidth` check.
  const artRef = useRef<HTMLImageElement | null>(null);
  const [artFailed, setArtFailed] = useState(false);
  useEffect(() => {
    setArtFailed(false);
    const img = artRef.current;
    if (img && img.complete && img.naturalWidth === 0) setArtFailed(true);
  }, [coverImageUrl]);
  const showArt = Boolean(coverImageUrl) && !artFailed;

  return (
    <div
      ref={ref}
      aria-hidden
      className={`booster ${className}`}
      data-live={live ? "true" : undefined}
      style={{ ["--p1" as string]: p.from, ["--p2" as string]: p.to }}
    >
      <div className="booster-skin">
        {showArt ? (
          <img
            ref={artRef}
            src={coverImageUrl ?? undefined}
            alt=""
            onError={() => setArtFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
            referrerPolicy="no-referrer"
            draggable={false}
          />
        ) : (
          fan.length > 0 && (
            <div className="booster-covers">
              {fan.map((src) => (
                <img
                  key={src}
                  src={src}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  draggable={false}
                />
              ))}
            </div>
          )
        )}
        <div className="booster-crimp top-0" />
        <div className="booster-crimp bottom-0" />
        <div className="booster-meta">
          <div className="s">{series}</div>
          <h3>{name}</h3>
          <div className="row">
            <span>{meta}</span>
            {price && <span>{price}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Short display name for a starter pack: "Modern Fantasy Starter" → "Fantasy".
 * Leaves any other pack name untouched.
 */
export function boosterTitle(name: string): string {
  const m = /^Modern (.+) Starter$/.exec(name);
  return m ? m[1]! : name;
}
