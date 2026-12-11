/**
 * Regenerate every raster favicon / PWA icon from `public/favicon.svg`.
 *
 * Produces:
 *   - public/favicon.ico          (16, 32, 48: the "small" variant, see below)
 *   - public/apple-touch-icon.png (180×180, full-bleed: iOS rounds it itself)
 *   - public/logo192.png          (192×192 PWA icon, rounded tile)
 *   - public/logo512.png          (512×512 PWA icon, rounded tile)
 *   - public/maskable512.png      (512×512 maskable: full-bleed void, the
 *                                  art scaled into the central 80% safe zone)
 *
 * The SVG is hand-drawn and marks three hooks this script relies on:
 *   - `<rect id="tile" … rx="…">`: the background. Full-bleed variants drop
 *     its corner radius so iOS / Android masks never show transparent corners.
 *   - `<g id="art">`: everything on top of the tile. The maskable variant
 *     scales it about the centre.
 *   - `class="detail"`: fine detail (page lines, sparkle) that turns to mush
 *     below 64px. The ICO sizes drop it and enlarge the art slightly.
 *
 *   bun run favicons
 *
 * `sharp` and `png-to-ico` are lazy-imported so `tsc --noEmit` doesn't need
 * their types resolved for the app build.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(here, "..", "public");

const fullBleed = (svg: string) =>
  svg.replace(/(<rect id="tile"[^>]*?)\s+rx="[\d.]+"/, "$1");

const scaleArt = (svg: string, k: number) =>
  svg.replace(
    '<g id="art">',
    `<g id="art" transform="translate(256 256) scale(${k}) translate(-256 -256)">`,
  );

const small = (svg: string) =>
  scaleArt(
    svg
      .replace(/<g class="detail">[\s\S]*?<\/g>/g, "")
      .replace(/<(\w+) class="detail"[^>]*\/>/g, ""),
    1.08,
  );

async function main() {
  const sharp = (await import("sharp")).default;
  const pngToIco = (await import("png-to-ico")).default;

  const source = await readFile(path.join(publicDir, "favicon.svg"), "utf8");

  const render = (svg: string, size: number) =>
    sharp(Buffer.from(svg), { density: Math.max(72, (size / 512) * 72 * 4) })
      .resize(size, size)
      .png({ compressionLevel: 9 })
      .toBuffer();

  const outputs: Array<[string, Promise<Buffer>]> = [
    ["logo192.png", render(source, 192)],
    ["logo512.png", render(source, 512)],
    ["apple-touch-icon.png", render(fullBleed(source), 180)],
    ["maskable512.png", render(scaleArt(fullBleed(source), 0.8), 512)],
  ];
  for (const [name, buf] of outputs) {
    await writeFile(path.join(publicDir, name), await buf);
    console.log(`wrote public/${name}`);
  }

  const ico = await pngToIco(
    await Promise.all([16, 32, 48].map((s) => render(small(source), s))),
  );
  await writeFile(path.join(publicDir, "favicon.ico"), ico);
  console.log("wrote public/favicon.ico");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
