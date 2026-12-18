import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AA, contrastRatio, luminance } from "./contrast";

describe("contrastRatio", () => {
  it("donne les valeurs de référence WCAG", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    // Exemple connu : #767676 sur blanc ≈ 4,54 (le gris le plus clair conforme AA).
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });

  it("est symétrique", () => {
    expect(contrastRatio("#1f4e79", "#faf8f4")).toBe(contrastRatio("#faf8f4", "#1f4e79"));
  });

  it("refuse une couleur mal formée", () => {
    expect(() => luminance("#fff")).toThrow(/invalide/);
    expect(() => luminance("bleu")).toThrow(/invalide/);
  });
});

/** Jetons `--color-*` déclarés dans la feuille de style de l'application. */
function tokens(): Record<string, string> {
  const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6})\s*;/gi)) {
    if (m[1] && m[2]) out[m[1]] = m[2];
  }
  return out;
}

describe("jetons du design system (WCAG 2.2 AA)", () => {
  const t = tokens();
  const color = (name: string) => {
    const value = t[name];
    if (!value) throw new Error(`Jeton --color-${name} absent de styles.css`);
    return value;
  };

  // Paires réellement utilisées par les composants (docs/DESIGN_SYSTEM.md).
  const textPairs: [string, string][] = [
    ...["paper", "surface", "sunken", "accent-subtle"].flatMap((bg): [string, string][] => [
      ["ink", bg],
      ["ink-muted", bg],
      ["accent", bg],
    ]),
    ...["paper", "surface"].flatMap((bg): [string, string][] =>
      ["success", "warning", "danger"].map((fg): [string, string] => [fg, bg]),
    ),
    ["success", "success-subtle"],
    ["warning", "warning-subtle"],
    ["danger", "danger-subtle"],
    ["info", "info-subtle"],
    ["ink", "success-subtle"],
    ["ink", "warning-subtle"],
    ["ink", "danger-subtle"],
    ["ink", "info-subtle"],
    ["white", "accent"],
    ["white", "accent-hover"],
    ["white", "danger"],
    ["white", "danger-hover"],
  ];

  it.each(textPairs)("texte %s sur %s : au moins 4,5:1", (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(AA.text);
  });

  // Contours des champs et indicateur de focus (1.4.11).
  const nonTextPairs: [string, string][] = [
    ["border-strong", "paper"],
    ["border-strong", "surface"],
    ["border-strong", "sunken"],
    ["accent", "paper"],
    ["accent", "sunken"],
  ];

  it.each(nonTextPairs)("contour %s sur %s : au moins 3:1", (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(AA.nonText);
  });
});
