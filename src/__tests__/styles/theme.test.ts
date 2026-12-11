import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Holo Night theme guards — the things a later edit could quietly break.
 */
const CSS = readFileSync("src/styles.css", "utf8");

function token(name: string): string {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(CSS);
  if (!m) throw new Error(`token --${name} not found as a hex color`);
  return m[1]!;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(
    (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
  );
  const lin = (c: number) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  return 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("contrast on the void", () => {
  const grounds = ["bg", "panel", "panel-2"];

  it.each(["text", "text-dim", "text-faint", "accent", "danger"])(
    "--%s clears WCAG AA (4.5:1) for body text on every ground",
    (fg) => {
      for (const g of grounds) {
        expect(
          contrast(token(fg), token(g)),
          `${fg} on ${g}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it.each(["common", "uncommon", "rare", "foil", "legendary"])(
    "rarity %s color reads as text on the panels (used for chips/labels)",
    (r) => {
      for (const g of grounds) {
        expect(contrast(token(`rarity-${r}`), token(g))).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    },
  );

  it("dark text on the volt accent (primary buttons) clears AA", () => {
    expect(
      contrast(token("on-accent"), token("accent")),
    ).toBeGreaterThanOrEqual(4.5);
  });
});

describe("reduced motion", () => {
  const block = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g;
  const blocks = [...CSS.matchAll(block)].map((m) => m[1]!).join("\n");

  it("collapses animations and pins the card tilt", () => {
    expect(blocks).toMatch(/animation-duration:\s*0\.001ms !important/);
    expect(blocks).toMatch(/\.tcg-body\s*\{[^}]*transform:\s*none !important/);
    expect(blocks).toMatch(/\.tcg-glare\s*\{[^}]*display:\s*none/);
  });

  it("only runs the live foil drift when motion is allowed", () => {
    // Every holo-drift / ember-shift animation must sit inside a
    // `prefers-reduced-motion: no-preference` block.
    const allowed = [
      ...CSS.matchAll(
        /@media \(prefers-reduced-motion: no-preference\) \{([\s\S]*?)\n\}/g,
      ),
    ]
      .map((m) => m[1]!)
      .join("\n");
    const uses = CSS.match(/animation:\s*(holo-drift|ember-shift)/g) ?? [];
    const inside =
      allowed.match(/animation:\s*(holo-drift|ember-shift)/g) ?? [];
    expect(uses.length).toBeGreaterThan(0);
    expect(inside.length).toBe(uses.length);
  });
});

describe("focus", () => {
  it("has a global visible focus ring", () => {
    expect(CSS).toMatch(
      /:focus-visible\s*\{\s*outline:\s*2px solid var\(--focus-ring\)/,
    );
  });
});

describe("no botanical-journal leftovers", () => {
  function walk(dir: string): Array<string> {
    return readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory())
        return p.includes("__tests__") ? [] : walk(p);
      return /\.(tsx?|css)$/.test(f) ? [p] : [];
    });
  }

  it("uses none of the retired tokens, classes or fonts anywhere in src/", () => {
    const retired =
      /--sea-ink|--lagoon|--palm\b|--clay\b|--foam\b|--sand\b|--bg-base|island-shell|island-kicker|display-title|Fraunces|Manrope|ThemeToggle|data-theme/;
    const offenders = walk("src").filter((f) =>
      retired.test(readFileSync(f, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
