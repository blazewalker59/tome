import type { Renderer } from "@/lib/packs/opening";
import { chooseRenderer, probeWebGL } from "@/lib/packs/opening";
import { prefersReducedMotion } from "@/lib/ui/holo-tilt";

/**
 * The 3D-or-CSS decision for this session, made once and shared by the
 * Packs landing and the opening (so moving between them never flashes the
 * other renderer). Browser only; null until first asked.
 */

const GL_LOST_KEY = "tome:pack-gl-lost";
let cached: Renderer | null = null;

export function cachedRenderer(): Renderer | null {
  return cached;
}

export function pickRenderer(): Renderer {
  if (cached) return cached;
  let lost = false;
  try {
    lost = sessionStorage.getItem(GL_LOST_KEY) === "1";
  } catch {
    /* private mode */
  }
  const conn = (navigator as { connection?: { saveData?: boolean } })
    .connection;
  cached = chooseRenderer({
    webgl: probeWebGL(),
    reducedMotion: prefersReducedMotion(),
    contextLost: lost,
    saveData: Boolean(conn?.saveData),
  });
  return cached;
}

/** The GPU let us down: CSS for the rest of the session. */
export function demoteRenderer(reason: "load" | "lost"): void {
  cached = "css";
  if (reason === "lost") {
    try {
      sessionStorage.setItem(GL_LOST_KEY, "1");
    } catch {
      /* private mode */
    }
  }
}

/** Tests only. */
export function resetRendererCache(): void {
  cached = null;
}
