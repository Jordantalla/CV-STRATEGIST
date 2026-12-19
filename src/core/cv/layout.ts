/**
 * Réglages de mise en page proposés (D-023). Listes fermées, identiques à la
 * migration 0008 et à `db/cv.rs` : l'interface ne propose que ce que Rust accepte.
 */
import type { CvLayout, CvTemplate } from "../../lib/ipc";

export const FONT_SIZES = [9, 9.5, 10, 10.5, 11, 11.5, 12] as const;
export const MARGINS_MM = [12, 15, 18, 20, 25] as const;

/** Couleurs d'accent : sobres, toutes lisibles sur fond blanc (contraste ≥ 4,5:1, vérifié par test). */
export const ACCENTS = [
  { value: "#1f4e79", name: "Bleu encre" },
  { value: "#0e5a6b", name: "Bleu pétrole" },
  { value: "#1d5c45", name: "Vert sapin" },
  { value: "#7a2335", name: "Bordeaux" },
  { value: "#3b4652", name: "Ardoise" },
  { value: "#1a1c1e", name: "Noir" },
] as const;

export const BODY_FONT_LABEL: Record<CvLayout["bodyFont"], string> = {
  sans: "Sans empattements",
  serif: "Avec empattements",
};

export const SPACING_LABEL: Record<CvLayout["spacing"], string> = {
  compact: "Serré",
  normal: "Normal",
  airy: "Aéré",
};

export const MARGIN_LABEL: Record<(typeof MARGINS_MM)[number], string> = {
  12: "Étroites (12 mm)",
  15: "Réduites (15 mm)",
  18: "Normales (18 mm)",
  20: "Larges (20 mm)",
  25: "Très larges (25 mm)",
};

/** Mise en page par défaut ; le modèle « Étudiant / Junior » vise une page (comme `CvLayout::default_for`). */
export const defaultLayout = (template: CvTemplate): CvLayout => ({
  fontSize: 10.5,
  marginMm: 18,
  accent: ACCENTS[0].value,
  bodyFont: "sans",
  spacing: "normal",
  maxPages: template === "junior" ? 1 : 2,
});

/** Taille affichée à la française : « 10,5 pt ». */
export const formatPt = (size: number) => `${String(size).replace(".", ",")} pt`;

/** Rapport de contraste WCAG entre deux couleurs #rrggbb. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
