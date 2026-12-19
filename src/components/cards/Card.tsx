import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { CardData, Plate } from "@/lib/cards/types";
import { CoverImage } from "@/components/CoverImage";
import {
  FINISH_STYLES,
  finishOf,
  formatGenre,
  genreCode,
  joinMeta,
} from "@/lib/cards/style";
import { useHoloTilt, useReducedMotionPref } from "@/lib/ui/holo-tilt";

export interface CardProps {
  card: CardData;
  /** Defaults to false (front shown). Click flips. */
  startFlipped?: boolean;
  /**
   * When provided, a "Details" link appears once the card is flipped to its
   * back. Omitted during the rip reveal, where the card isn't yet linked.
   */
  detailHref?: string;
  /**
   * Controls the cover's `loading` attribute. Large grids opt into `lazy`
   * for off-screen cards so only the above-the-fold covers load eagerly.
   */
  coverLoading?: "eager" | "lazy";
  /**
   * Hero mode: animates the foil (Holo Foil / Mythic) and follows the
   * gyroscope where available. Use on at most one card per screen — the
   * detail page hero, the card being revealed — never across a grid.
   */
  live?: boolean;
  /** Optional collector number printed in the foot, e.g. "007/020". */
  serial?: string;
  /**
   * When false the card is purely decorative: no flip button, no tilt,
   * hidden from assistive tech (use for thumbnails next to a real label).
   */
  interactive?: boolean;
  /**
   * When false the built-in flip button is omitted (the card still tilts).
   * Used by the rip reveal, which drives its own face-down → face-up flip.
   */
  flippable?: boolean;
  /** Sizing classes. The card fills its width at a fixed 63:88 ratio. */
  className?: string;
}

/**
 * A Tome card — an original TCG layout: name bar with finish gem, art
 * window, type line (genre · year · set code), a text box with the book's
 * mood tags as "keywords" and a flavor line from the synopsis, and a
 * collector foot with the page count.
 *
 * The copy's FINISH speaks through the frame (`data-print`):
 *   standard → brushed steel     foil   → silver foil + glitter edge
 *   holo     → prismatic holo    mythic → full-art cover, ember frame
 * Your rating adds an EDGE once read (`data-edge`): gilt at 4★, holo at 5★.
 * Set cards print their collector number in the foot ("MF 012/062").
 *
 * The front face is decorative and `aria-hidden`; the flip button's label
 * and the back face carry the accessible content, so screen readers get
 * one clean description instead of every string twice.
 *
 * Structure: `.tcg-body` takes the pointer tilt, `.tcg-flip` inside it takes
 * the flip — separate elements so the two transforms never fight, and so the
 * reduced-motion rule can pin the tilt without breaking the flip.
 */
export function Card({
  card,
  startFlipped = false,
  detailHref,
  coverLoading = "eager",
  live = false,
  serial,
  interactive = true,
  flippable = true,
  className = "w-full max-w-[300px]",
}: CardProps) {
  const [flipped, setFlipped] = useState(startFlipped);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const reduceMotion = useReducedMotionPref();
  const finish = finishOf(card);
  const look = FINISH_STYLES[finish];
  const setLine = card.set
    ? `${card.set.code} ${String(card.set.number).padStart(3, "0")}/${String(card.set.total).padStart(3, "0")}`
    : null;
  const genreLabel = formatGenre(card.genre);
  const code = genreCode(card.genre);
  const authors = card.authors.join(", ");
  const flavor = firstSentence(card.description);
  const keywords = card.moodTags.slice(0, 3);

  useHoloTilt(rootRef, { gyro: live, disabled: !interactive });

  return (
    <div
      ref={rootRef}
      className={`tcg group ${className}`}
      data-print={finish}
      data-state={card.plate?.state}
      data-edge={
        card.plate?.edge && card.plate.edge !== "none"
          ? card.plate.edge
          : undefined
      }
      data-live={live ? "true" : undefined}
      aria-hidden={interactive ? undefined : true}
    >
      <div className="tcg-body">
        <motion.div
          className="absolute inset-0 [transform-style:preserve-3d]"
          initial={false}
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={
            reduceMotion
              ? { duration: 0 }
              : { type: "spring", stiffness: 180, damping: 20, mass: 0.9 }
          }
        >
          {/* Front */}
          <div className="tcg-face tcg-frame" aria-hidden="true">
            <div className="tcg-holo" />
            <div className="tcg-inner">
              <div className="tcg-name">
                <span>{card.title}</span>
                <span className={look.gem} />
              </div>
              <div className="tcg-art">
                <CoverImage
                  src={card.coverUrl}
                  alt=""
                  loading={coverLoading}
                  decoding="async"
                  fetchPriority={coverLoading === "eager" ? "high" : "low"}
                  draggable={false}
                  fallback={
                    <div className="grid h-full w-full place-items-center bg-[var(--panel-2)] p-[6cqw] text-center font-[family-name:var(--font-display)] text-[7cqw] text-[var(--text-dim)]">
                      {card.title}
                    </div>
                  }
                />
                <div className="tcg-holo" />
                {card.plate?.state === "proof" && (
                  <span className="tcg-stamp">Unread proof</span>
                )}
                {card.plate?.state === "reading" && (
                  <span className="tcg-ribbon">Reading</span>
                )}
              </div>
              <div className="tcg-type">
                <span className="truncate">
                  {joinMeta(genreLabel, card.publishedYear || null)}
                </span>
                <span>{code}</span>
              </div>
              <div className="tcg-text">
                {keywords.length > 0 && (
                  <strong>{keywords.map(capitalize).join(" · ")}</strong>
                )}
                {flavor && <q>{flavor}</q>}
              </div>
              {card.plate?.state === "bound" ? (
                <div className="tcg-foot tcg-plate">
                  <span className="truncate">
                    Ex Libris
                    {card.plate.readerNumber
                      ? ` · Reader #${card.plate.readerNumber}`
                      : ""}
                  </span>
                  <span className="pp">{readLabel(card.plate)}</span>
                </div>
              ) : (
                <div className="tcg-foot">
                  <span className="truncate">
                    {joinMeta(
                      serial ? `${code} ${serial}` : (setLine ?? code),
                      authors,
                    )}
                  </span>
                  {card.pageCount > 0 && (
                    <span className="pp">{card.pageCount} pp</span>
                  )}
                </div>
              )}
            </div>
            {finish === "mythic" && (
              <span className="tcg-serial">
                MYTHIC{setLine ? ` · ${setLine}` : ""}
              </span>
            )}
            <div className="tcg-glare" />
          </div>

          {/* Back */}
          <div className="tcg-face tcg-back">
            <div className="flex items-center gap-2">
              <span className={look.gem} aria-hidden />
              <p className="eyebrow !text-[3.2cqw]">
                {card.plate ? look.label : "Standard"}
                {card.set ? ` · ${card.set.name} #${card.set.number}` : ""}
              </p>
            </div>
            <div>
              <h3 className="text-[var(--text)]">{card.title}</h3>
              {authors && (
                <p className="mt-[1cqw] text-[4cqw] text-[var(--text-dim)]">
                  {authors}
                </p>
              )}
            </div>
            {card.plate && <PlateBlock plate={card.plate} />}
            <p
              className={`${card.plate ? "line-clamp-3" : "line-clamp-5"} text-[3.9cqw] leading-relaxed text-[var(--text)]/90`}
            >
              {card.description}
            </p>
            {keywords.length > 0 && (
              <div className="flex flex-wrap gap-[1.4cqw]">
                {keywords.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-[var(--line-strong)] px-[2.2cqw] py-[0.6cqw] text-[3.1cqw] font-medium text-[var(--text-dim)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
            <dl className="mt-auto grid grid-cols-3 gap-[2cqw] font-[family-name:var(--font-mono)] text-[2.9cqw] uppercase text-[var(--text-dim)]">
              <div>
                <dt>Pages</dt>
                <dd className="text-[4cqw] text-[var(--text)]">
                  {card.pageCount || "—"}
                </dd>
              </div>
              <div>
                <dt>Year</dt>
                <dd className="text-[4cqw] text-[var(--text)]">
                  {card.publishedYear || "—"}
                </dd>
              </div>
              <div>
                <dt>Genre</dt>
                <dd className="truncate text-[4cqw] text-[var(--text)]">
                  {code}
                </dd>
              </div>
            </dl>
          </div>
        </motion.div>
      </div>

      {interactive && flippable && (
        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          aria-pressed={flipped}
          aria-label={`${card.title}${authors ? ` by ${authors}` : ""}. ${look.label}${genreLabel ? ` ${genreLabel}` : ""} card${card.plate ? `, ${STATE_LABEL[card.plate.state]}` : ""}. ${
            flipped ? "Showing details; click to flip back." : "Click to flip."
          }`}
          className="absolute inset-0 z-10 cursor-pointer rounded-[4.6cqw] bg-transparent"
        />
      )}

      {/* Details link — a sibling of the flip container (not inside the 3D
          face) so it can sit above the flip button in the stacking order. It
          only exists while the back is showing. */}
      <AnimatePresence>
        {interactive && flippable && detailHref && flipped && (
          <motion.div
            className="absolute right-[4cqw] top-[4cqw] z-20"
            initial={{ opacity: 0 }}
            animate={{
              opacity: 1,
              transition: { delay: reduceMotion ? 0 : 0.25 },
            }}
            exit={{ opacity: 0 }}
          >
            <Link
              to={detailHref}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Open ${card.title} details`}
              title="Open details"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--line-strong)] bg-[var(--panel)] text-[var(--text)] shadow-md hover:bg-[var(--panel-2)]"
            >
              <ArrowUpRight aria-hidden className="h-4 w-4" />
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Face-down card (the back pattern) — used while a pack is being opened.
 */
export function CardBack({ className = "w-full" }: { className?: string }) {
  return (
    <div className={`tcg ${className}`} aria-hidden>
      <div className="tcg-cardback">
        <div>
          <span>T</span>
        </div>
      </div>
    </div>
  );
}

const STATE_LABEL = {
  proof: "unread",
  reading: "reading",
  bound: "read",
} as const;

function readLabel(plate: Plate): string {
  if (plate.boundAt) {
    return new Date(plate.boundAt).toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
    });
  }
  return plate.preTome ? "Before Tome" : "Read";
}

function stars(rating: number): string {
  const full = Math.floor(rating);
  return "★".repeat(full) + (rating - full >= 0.5 ? "½" : "");
}

/** The bookplate on the card back: whose copy this is, and its story. */
function PlateBlock({ plate }: { plate: Plate }) {
  return (
    <div className="rounded-[2.4cqw] border border-[var(--line-strong)] bg-[var(--surface-muted)] px-[3cqw] py-[2cqw] font-[family-name:var(--font-mono)] text-[3cqw] uppercase tracking-[0.08em] text-[var(--text-dim)]">
      <p className="text-[var(--kicker)]">
        Ex Libris · {STATE_LABEL[plate.state]}
      </p>
      {plate.state === "bound" && (
        <p className="mt-[0.8cqw] text-[var(--text)]">
          {plate.readerNumber ? `Reader #${plate.readerNumber} · ` : ""}
          {readLabel(plate)}
          {plate.rating ? ` · ${stars(plate.rating)}` : ""}
        </p>
      )}
      <p className="mt-[0.8cqw]">From: {plate.source}</p>
      {plate.polish > 0 &&
        plate.finish !== "holo" &&
        plate.finish !== "mythic" && (
          <p className="mt-[0.8cqw]" aria-label={`Polish ${plate.polish} of 3`}>
            Polish {"●".repeat(plate.polish)}
            {"○".repeat(Math.max(0, 3 - plate.polish))}
          </p>
        )}
    </div>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** First sentence of the synopsis, stripped of markdown emphasis. */
function firstSentence(text: string): string {
  const clean = text
    .replace(/[*_#]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  const m = /^(.{20,160}?[.!?])(\s|$)/.exec(clean);
  return m ? m[1]! : clean.slice(0, 140);
}
