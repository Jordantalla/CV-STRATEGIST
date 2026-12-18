/**
 * Contraste entre deux couleurs selon WCAG 2.2 (luminance relative sRGB).
 * Sert à vérifier automatiquement les paires de jetons du design system.
 */

/** Couleur hexadécimale à 6 chiffres, avec « # ». */
const HEX = /^#([0-9a-f]{6})$/i;

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Luminance relative d'une couleur « #rrggbb » (0 = noir, 1 = blanc). */
export function luminance(hex: string): number {
  const match = HEX.exec(hex);
  if (!match?.[1]) throw new Error(`Couleur invalide : ${hex}`);
  const n = Number.parseInt(match[1], 16);
  return 0.2126 * channel((n >> 16) & 0xff) + 0.7152 * channel((n >> 8) & 0xff) + 0.0722 * channel(n & 0xff);
}

/** Rapport de contraste, de 1 (aucun) à 21 (noir sur blanc). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Seuils WCAG 2.2 niveau AA. */
export const AA = {
  /** Texte courant (1.4.3). */
  text: 4.5,
  /** Grand texte : 24 px, ou 18,66 px en gras (1.4.3). */
  largeText: 3,
  /** Composants d'interface et indicateurs graphiques (1.4.11). */
  nonText: 3,
} as const;
