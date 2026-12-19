import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  motion,
  useDragControls,
  useReducedMotion,
} from "motion/react";
import type { ReactNode } from "react";

/**
 * Bottom sheet for pickers on mobile (a centred panel on wider screens).
 * Above the tab bar, padded for the home indicator, scrolls inside itself,
 * closes on backdrop tap, Escape, or a downward flick of the handle.
 */
export function Sheet({
  open,
  title,
  onClose,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  // Portal to <body>: a sheet opened inside a fixed stage (e.g. /packs)
  // would otherwise be trapped in its stacking context, under the tab bar.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useDragControls();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center">
          <motion.button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            className="relative flex max-h-[78dvh] w-full flex-col rounded-t-3xl border border-b-0 border-[var(--line)] bg-[var(--bg)] outline-none sm:max-w-md sm:rounded-3xl sm:border-b"
            initial={reduce ? { opacity: 0 } : { y: "100%" }}
            animate={reduce ? { opacity: 1 } : { y: 0 }}
            exit={reduce ? { opacity: 0 } : { y: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 40 }}
            drag={reduce ? false : "y"}
            dragControls={drag}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 600) onClose();
            }}
          >
            {/* Handle + header: the only places a drag starts, so the list scrolls freely. */}
            <div
              className="shrink-0 touch-none"
              onPointerDown={(e) => drag.start(e)}
            >
              <div
                className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[var(--line)]"
                aria-hidden
              />
              <div className="flex items-center justify-between px-5 pb-2 pt-3">
                <h2 className="display text-lg font-bold text-[var(--text)]">
                  {title}
                </h2>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[36px] rounded-full px-3 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]"
                >
                  Done
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-3">
              {children}
            </div>
            {footer && (
              <div className="shrink-0 border-t border-[var(--line)] px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
                {footer}
              </div>
            )}
            {!footer && (
              <div className="h-[env(safe-area-inset-bottom)] shrink-0" />
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
