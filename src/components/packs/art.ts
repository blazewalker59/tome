/**
 * Pack and card-back artwork, drawn to canvas at runtime (no image assets,
 * no CORS). Each surface is drawn twice from the same layout: once in
 * colour, once as a material mask (G = roughness, B = metalness) so printed
 * ink reads matte and the foil around it reads metallic.
 */

import type { PackLook, PackPalette } from "@/lib/packs/palette";
import { PACK_PALETTE } from "@/lib/packs/palette";

/** Pack proportions in world units (shared with the geometry). */
export const PACK = {
  W: 2.4,
  H: 3.8,
  /** Crimp band height at top and bottom. */
  C: 0.27,
} as const;

/** Where the seam tears: inside the top crimp, near its lower edge. */
export const SEAM_Y = PACK.H / 2 - PACK.C * 0.62;

const TEX_W = 1024;
const TEX_H = Math.round((TEX_W * PACK.H) / PACK.W);
const CRIMP_PX = (PACK.C / PACK.H) * TEX_H;

type Pass = "color" | "mask";

const FOIL_MASK = "rgb(0, 66, 255)"; // roughness .26, metalness 1
const INK_MASK = "rgb(0, 168, 0)"; // roughness .66, metalness 0
const SATIN_MASK = "rgb(0, 120, 150)"; // half-metal print over foil

export async function fontsReady(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const wait = Promise.all([
    document.fonts.load('900 120px "Unbounded Variable"'),
    document.fonts.load('600 40px "JetBrains Mono Variable"'),
  ]);
  await Promise.race([wait, new Promise((r) => setTimeout(r, 1200))]);
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Classic security-print rosette: interleaved sine rings. */
function rosette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  stroke: string,
  rings = 34,
) {
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2.6;
  for (let k = 0; k < rings; k++) {
    ctx.beginPath();
    const phase = (k / rings) * Math.PI * 2;
    for (let t = 0; t <= 360; t++) {
      const a = (t / 360) * Math.PI * 2;
      const rr = r * (0.62 + 0.38 * Math.sin(a * 9 + phase) * Math.cos(a * 3));
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function sunburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  fill: string,
  rays = 72,
) {
  ctx.save();
  ctx.fillStyle = fill;
  const R = TEX_H;
  for (let i = 0; i < rays; i++) {
    const a0 = (i / rays) * Math.PI * 2;
    const a1 = a0 + (Math.PI * 2) / rays / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
    ctx.lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function crimps(ctx: CanvasRenderingContext2D, pal: PackPalette, pass: Pass) {
  for (const y0 of [0, TEX_H - CRIMP_PX]) {
    if (pass === "mask") {
      ctx.fillStyle = SATIN_MASK;
      ctx.fillRect(0, y0, TEX_W, CRIMP_PX);
      continue;
    }
    const g = ctx.createLinearGradient(0, y0, 0, y0 + CRIMP_PX);
    g.addColorStop(0, pal.crimp[0]);
    g.addColorStop(0.5, pal.crimp[1]);
    g.addColorStop(1, pal.crimp[0]);
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, TEX_W, CRIMP_PX);
    // Pressed ridges
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    for (let x = 0; x < TEX_W; x += 12.8) ctx.fillRect(x, y0, 4, CRIMP_PX);
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    for (let x = 6; x < TEX_W; x += 12.8) ctx.fillRect(x, y0, 2, CRIMP_PX);
  }
}

/** Three fanned card silhouettes: what's inside, with the count. */
function emblem(
  ctx: CanvasRenderingContext2D,
  pal: PackPalette,
  pass: Pass,
  count: number,
  cy: number,
) {
  const w = 250;
  const h = (w * 88) / 63;
  const cx = TEX_W / 2;
  for (const [i, rot] of [
    [0, -0.24],
    [1, 0.24],
    [2, 0],
  ] as const) {
    ctx.save();
    ctx.translate(cx, cy + h * 0.5);
    ctx.rotate(rot);
    ctx.translate(-w / 2, -h);
    roundRect(ctx, 0, 0, w, h, 22);
    if (pass === "mask") {
      ctx.fillStyle = i === 2 ? INK_MASK : SATIN_MASK;
      ctx.fill();
    } else {
      ctx.fillStyle = i === 2 ? pal.ink : pal.inkSoft;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = pal.hi;
      ctx.stroke();
    }
    if (i === 2) {
      // Inner frame and the count, foil showing through the ink
      roundRect(ctx, 18, 18, w - 36, h - 36, 14);
      if (pass === "mask") {
        ctx.strokeStyle = FOIL_MASK;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = SATIN_MASK;
      } else {
        ctx.strokeStyle = pal.hi;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = pal.hi;
      }
      ctx.font = '900 200px "Unbounded Variable", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(count), w / 2, h * 0.47);
      ctx.font = '600 26px "JetBrains Mono Variable", monospace';
      ctx.fillText("CARDS", w / 2, h * 0.8);
    }
    ctx.restore();
  }
}

function front(
  ctx: CanvasRenderingContext2D,
  pal: PackPalette,
  pass: Pass,
  kind: PackLook,
  title: string,
  count: number,
) {
  const cx = TEX_W / 2;
  const cy = TEX_H * 0.42;
  if (pass === "color") {
    const g = ctx.createLinearGradient(0, 0, TEX_W, TEX_H);
    g.addColorStop(0, pal.foil[0]);
    g.addColorStop(1, pal.foil[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, TEX_W, TEX_H);
    sunburst(ctx, cx, cy, "rgba(255,255,255,0.07)");
    rosette(ctx, cx, cy, 560, "rgba(255,255,255,0.13)", 22);
    rosette(ctx, cx, cy, 380, "rgba(0,0,0,0.09)", 14);
  } else {
    ctx.fillStyle = FOIL_MASK;
    ctx.fillRect(0, 0, TEX_W, TEX_H);
  }

  // Wordmark
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = '900 104px "Unbounded Variable", sans-serif';
  ctx.fillStyle = pass === "mask" ? INK_MASK : pal.ink;
  ctx.fillText("TOME", cx, CRIMP_PX + 150);
  ctx.font = '600 26px "JetBrains Mono Variable", monospace';
  ctx.fillStyle = pass === "mask" ? INK_MASK : pal.ink;
  ctx.fillText("·  B O O K   C A R D S  ·", cx, CRIMP_PX + 198);

  emblem(ctx, pal, pass, count, cy - 40);

  // Ink panel with the pack name in foil
  const py = TEX_H * 0.68;
  const ph = 300;
  roundRect(ctx, 70, py, TEX_W - 140, ph, 36);
  ctx.fillStyle = pass === "mask" ? INK_MASK : pal.ink;
  ctx.fill();
  if (pass === "color") {
    ctx.lineWidth = 4;
    ctx.strokeStyle = pal.hi;
    ctx.stroke();
  }
  let size = 150;
  ctx.font = `900 ${size}px "Unbounded Variable", sans-serif`;
  while (ctx.measureText(title).width > TEX_W - 220 && size > 60) {
    size -= 6;
    ctx.font = `900 ${size}px "Unbounded Variable", sans-serif`;
  }
  if (pass === "color") {
    const g = ctx.createLinearGradient(120, py, TEX_W - 120, py + ph);
    g.addColorStop(0, pal.hi);
    g.addColorStop(0.5, pal.foil[0]);
    g.addColorStop(1, pal.foil[1]);
    ctx.fillStyle = g;
  } else ctx.fillStyle = FOIL_MASK;
  ctx.textBaseline = "middle";
  ctx.fillText(title, cx, py + ph * 0.44);
  ctx.font = '600 30px "JetBrains Mono Variable", monospace';
  ctx.fillStyle = pass === "mask" ? INK_MASK : pal.hi;
  ctx.fillText(
    kind === "first_edition"
      ? `YOUR SHELF · ${count} CARDS`
      : `STARTER SET · ${count} CARDS`,
    cx,
    py + ph * 0.8,
  );

  crimps(ctx, pal, pass);
}

function back(ctx: CanvasRenderingContext2D, pal: PackPalette, pass: Pass) {
  const cx = TEX_W / 2;
  if (pass === "color") {
    const g = ctx.createLinearGradient(TEX_W, 0, 0, TEX_H);
    g.addColorStop(0, pal.foil[0]);
    g.addColorStop(1, pal.foil[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, TEX_W, TEX_H);
    rosette(ctx, cx, TEX_H * 0.45, 640, "rgba(255,255,255,0.12)", 26);
  } else {
    ctx.fillStyle = FOIL_MASK;
    ctx.fillRect(0, 0, TEX_W, TEX_H);
  }
  // Centre seam, folded flat
  ctx.fillStyle = pass === "mask" ? SATIN_MASK : "rgba(0,0,0,0.18)";
  ctx.fillRect(cx - 40, 0, 80, TEX_H);
  roundRect(ctx, 120, TEX_H * 0.7, TEX_W - 240, 220, 28);
  ctx.fillStyle = pass === "mask" ? INK_MASK : pal.ink;
  ctx.fill();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = pass === "mask" ? INK_MASK : pal.hi;
  ctx.font = '900 64px "Unbounded Variable", sans-serif';
  ctx.fillText("TOME", cx, TEX_H * 0.7 + 80);
  ctx.font = '600 24px "JetBrains Mono Variable", monospace';
  ctx.fillText("YOUR READING, AS CARDS", cx, TEX_H * 0.7 + 150);
  crimps(ctx, pal, pass);
}

export interface PackArt {
  front: HTMLCanvasElement;
  frontMask: HTMLCanvasElement;
  back: HTMLCanvasElement;
  backMask: HTMLCanvasElement;
  /** Grey pattern driving the iridescence thickness (the holo sheen). */
  holo: HTMLCanvasElement;
  palette: PackPalette;
}

export function drawPackArt(
  kind: PackLook,
  title: string,
  count: number,
): PackArt {
  const pal = PACK_PALETTE[kind];
  const [f, fc] = canvas(TEX_W, TEX_H);
  front(fc, pal, "color", kind, title, count);
  const [fm, fmc] = canvas(TEX_W, TEX_H);
  front(fmc, pal, "mask", kind, title, count);
  const [b, bc] = canvas(TEX_W, TEX_H);
  back(bc, pal, "color");
  const [bm, bmc] = canvas(TEX_W, TEX_H);
  back(bmc, pal, "mask");
  const [h, hc] = canvas(512, Math.round(TEX_H / 2));
  hc.fillStyle = "#808080";
  hc.fillRect(0, 0, h.width, h.height);
  hc.scale(0.5, 0.5);
  sunburst(hc, TEX_W / 2, TEX_H * 0.42, "rgba(255,255,255,0.55)", 96);
  rosette(hc, TEX_W / 2, TEX_H * 0.42, 560, "rgba(0,0,0,0.6)");
  return {
    front: f,
    frontMask: fm,
    back: b,
    backMask: bm,
    holo: h,
    palette: pal,
  };
}

/** The card back, matching the DOM `CardBack`. */
export function drawCardBack(): HTMLCanvasElement {
  const w = 512;
  const h = Math.round((w * 88) / 63);
  const [c, ctx] = canvas(w, h);
  const r = w * 0.046;
  const pad = w * 0.023;
  roundRect(ctx, 0, 0, w, h, r);
  ctx.fillStyle = "#23233a";
  ctx.fill();
  roundRect(ctx, pad, pad, w - pad * 2, h - pad * 2, w * 0.029);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = "#13131f";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.lineWidth = w * 0.02 * 0.7;
  for (let x = -h; x < w + h; x += w * 0.04 * 1.41) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.stroke();
  }
  const glow = ctx.createRadialGradient(
    w / 2,
    h * 0.45,
    0,
    w / 2,
    h * 0.45,
    w * 0.55,
  );
  glow.addColorStop(0, "rgba(183,140,255,0.35)");
  glow.addColorStop(1, "rgba(183,140,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
  const g = ctx.createLinearGradient(w * 0.3, h * 0.3, w * 0.7, h * 0.6);
  g.addColorStop(0, "#7cf5ff");
  g.addColorStop(0.35, "#b78cff");
  g.addColorStop(0.7, "#ff8ad8");
  g.addColorStop(1, "#ffe14d");
  ctx.fillStyle = g;
  ctx.font = `900 ${w * 0.3}px "Unbounded Variable", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("T", w / 2, h / 2);
  return c;
}

/** Soft round sprite for glows and the snap flash. */
export function drawGlow(color: string): HTMLCanvasElement {
  const [c, ctx] = canvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return c;
}
