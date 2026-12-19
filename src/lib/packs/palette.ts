import type { PackKind } from "@/db/schema";

/** Foil, ink and crimp colours for each pack kind (3D pack and CSS fallback). */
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

export const PACK_PALETTE: Record<PackKind, PackPalette> = {
  puzzle: {
    foil: ["#d8ff5c", "#0f8f7c"],
    ink: "#0d1410",
    inkSoft: "#1d2b22",
    hi: "#efffb0",
    crimp: ["#9fd84a", "#e6ffb3"],
    glow: "rgba(198,255,61,0.55)",
  },
  daily: {
    foil: ["#6fe8ff", "#3b55ff"],
    ink: "#0a0f24",
    inkSoft: "#17204a",
    hi: "#c9f6ff",
    crimp: ["#5aa6ff", "#d4f2ff"],
    glow: "rgba(94,170,255,0.55)",
  },
  first_edition: {
    foil: ["#ffe08a", "#c0722a"],
    ink: "#2a0b16",
    inkSoft: "#46142a",
    hi: "#fff1c4",
    crimp: ["#d9a441", "#fff0bf"],
    glow: "rgba(255,190,90,0.55)",
  },
};
