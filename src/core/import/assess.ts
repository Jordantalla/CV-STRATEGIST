/**
 * Évaluation du texte extrait d'un CV importé, avant toute analyse :
 * y a-t-il assez de texte pour travailler, ou s'agit-il d'un document scanné ?
 */

export interface ImportedParagraph {
  text: string;
  /** Niveau de titre Word (1 = Titre 1), si connu. */
  heading: number | null;
  listItem: boolean;
}

export type ImportWarning =
  /** Pas (ou presque pas) de texte : PDF scanné ou image. L'OCR viendra plus tard. */
  | "no_text"
  /** Peu de texte par page : une partie est peut-être en image. */
  | "little_text";

/** En dessous de ce nombre de caractères utiles par page, la page est considérée sans texte. */
const MIN_CHARS_PER_PAGE = 40;
const LOW_CHARS_PER_PAGE = 300;

export function usefulChars(text: string): number {
  return text.replace(/\s+/g, "").length;
}

export function assessText(texts: string[], pageCount = 1): ImportWarning[] {
  const chars = texts.reduce((n, t) => n + usefulChars(t), 0);
  const perPage = chars / Math.max(1, pageCount);
  if (perPage < MIN_CHARS_PER_PAGE) return ["no_text"];
  if (perPage < LOW_CHARS_PER_PAGE) return ["little_text"];
  return [];
}

/** Paragraphes à partir du texte d'un PDF (une ligne = un paragraphe, sans structure connue). */
export function paragraphsFromLines(text: string): ImportedParagraph[] {
  return text
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== "")
    .map((l) => ({ text: l, heading: null, listItem: false }));
}
