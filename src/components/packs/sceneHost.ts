/**
 * One 3D pack scene for the Packs pages, handed between them.
 *
 * The landing (/packs) and the opening (/packs/$id) both show the same
 * booster. Instead of each building its own WebGL scene, they borrow this
 * one: its canvas is moved into whichever page is showing (a WebGL context
 * survives a DOM move), so tapping a pack on the landing carries the very
 * same live pack, mid-sway, into the opening. Released scenes linger
 * briefly for that hand-off, then are disposed. A torn pack is never reused.
 *
 * Kept free of three.js imports: the scene module is loaded on first use.
 */

import type { PackHandlers, PackScene } from "./pack3d/scene";
import type { PackLook } from "@/lib/packs/palette";

const LINGER_MS = 1500;

let held: { scene: PackScene; owners: number; timer: number | null } | null =
  null;
let loading: Promise<PackScene> | null = null;

/** The warm, still-sealed scene if there is one (synchronous hand-off). */
export function warmScene(): PackScene | null {
  return held && held.scene.reusable ? held.scene : null;
}

function claim(
  scene: PackScene,
  kind: PackLook,
  title: string,
  count: number,
  handlers: PackHandlers,
) {
  if (held?.timer) window.clearTimeout(held.timer);
  held =
    held?.scene === scene
      ? { ...held, owners: held.owners + 1, timer: null }
      : { scene, owners: 1, timer: null };
  scene.setHandlers(handlers);
  scene.setPack(kind, title, count);
  return scene;
}

export function claimWarm(
  kind: PackLook,
  title: string,
  count: number,
  handlers: PackHandlers,
): PackScene | null {
  const warm = warmScene();
  return warm ? claim(warm, kind, title, count, handlers) : null;
}

export async function acquireScene(
  kind: PackLook,
  title: string,
  count: number,
  handlers: PackHandlers,
): Promise<PackScene> {
  const warm = claimWarm(kind, title, count, handlers);
  if (warm) return warm;
  if (held && !held.scene.reusable) {
    held.scene.dispose();
    held = null;
  }
  if (!loading) {
    loading = import("./pack3d/scene")
      .then(({ PackScene }) =>
        PackScene.create({ kind, title, count, handlers }),
      )
      .finally(() => {
        loading = null;
      });
  }
  const scene = await loading;
  return claim(scene, kind, title, count, handlers);
}

/** Give a scene back. A sealed one lingers for the next page; a torn one goes. */
export function releaseScene(scene: PackScene): void {
  if (!held || held.scene !== scene) {
    scene.dispose();
    return;
  }
  held.owners = Math.max(0, held.owners - 1);
  if (held.owners > 0) return;
  scene.canvas.remove();
  if (!scene.reusable) {
    scene.dispose();
    held = null;
    return;
  }
  held.timer = window.setTimeout(() => {
    if (held?.scene === scene && held.owners === 0) {
      scene.dispose();
      held = null;
    }
  }, LINGER_MS);
}

/** For a context loss: forget the scene entirely. */
export function dropScene(scene: PackScene): void {
  if (held?.scene === scene) held = null;
  scene.dispose();
}
