/**
 * Pack looks: each starter set has its own foil (3D pack and CSS fallback),
 * plus the First Edition pack of your own imported books.
 */

export type PackLook =
  | "modern-fantasy"
  | "science-fiction"
  | "contemporary-fiction"
  | "contemporary-nonfiction"
  | "classics"
  | "first_edition";

export interface PackPalette {
  /** The foil's two gradient stops. */
  foil: readonly [string, string];
  /** Printed ink (panels, wordmark). */
  ink: string;
  inkSoft: string;
  /** Highlight: foil showing through the ink. */
  hi: string;
  crimp: readonly [string, string];
  /** Ambient glow behind the pack. */
  glow: string;
}

export const PACK_PALETTE: Record<PackLook, PackPalette> = {
  "modern-fantasy": {
    foil: ["#9d7bff", "#1fb8e8"],
    ink: "#0b0820",
    inkSoft: "#1d1640",
    hi: "#ebe3ff",
    crimp: ["#8a6cf0", "#d9ecff"],
    glow: "rgba(140,110,255,0.55)",
  },
  "science-fiction": {
    foil: ["#c4ff5c", "#2440ff"],
    ink: "#050b24",
    inkSoft: "#101b45",
    hi: "#efffd8",
    crimp: ["#97e05a", "#e4ffcf"],
    glow: "rgba(150,230,110,0.5)",
  },
  "contemporary-fiction": {
    foil: ["#ffb38a", "#d8407f"],
    ink: "#22091a",
    inkSoft: "#3d1430",
    hi: "#ffe6da",
    crimp: ["#f08a7a", "#ffe1d4"],
    glow: "rgba(255,120,140,0.5)",
  },
  "contemporary-nonfiction": {
    foil: ["#7ff2c9", "#13807f"],
    ink: "#061a17",
    inkSoft: "#0f302b",
    hi: "#dcfff3",
    crimp: ["#5cd6b0", "#d8fff0"],
    glow: "rgba(70,220,180,0.5)",
  },
  classics: {
    foil: ["#f0cf7a", "#7a1f2b"],
    ink: "#1e0a0e",
    inkSoft: "#3a1520",
    hi: "#fff1c4",
    crimp: ["#d9a441", "#fff0bf"],
    glow: "rgba(230,170,90,0.5)",
  },
  first_edition: {
    foil: ["#f6f8fc", "#8d97ab"],
    ink: "#121420",
    inkSoft: "#262a3d",
    hi: "#ffffff",
    crimp: ["#b7bfcf", "#ffffff"],
    glow: "rgba(220,228,245,0.45)",
  },
};

export function lookFor(setSlug: string | null | undefined): PackLook {
  return setSlug && setSlug in PACK_PALETTE
    ? (setSlug as PackLook)
    : "first_edition";
}
