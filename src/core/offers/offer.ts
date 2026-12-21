/**
 * Offres d'emploi (§4.4) : règles de saisie et mise en texte d'un fichier lu.
 * Les mêmes limites sont vérifiées par le processus natif (db/job_offer.rs).
 */
import type { ImportedParagraph } from "../import/assess";

export const OFFER_LIMITS = { title: 160, company: 120, location: 120, text: 50_000 } as const;

export interface OfferValues {
  title: string;
  company: string;
  location: string;
  contractType: string;
  experienceLevel: string;
  targetId: string;
  text: string;
}

/** Longueur en caractères, comme Rust et SQLite (un emoji compte pour un). */
const chars = (s: string) => [...s.trim()].length;

export function validateOffer(v: OfferValues): { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (chars(v.title) === 0) errors.title = "required";
  if (chars(v.text) === 0) errors.text = "required";
  for (const key of ["title", "company", "location", "text"] as const) {
    if (chars(v[key]) > OFFER_LIMITS[key]) errors[key] = "too_long";
  }
  return { errors };
}

const BULLET = /^\s*[•◦▪●‣∙·*–—-]\s/;

/**
 * Texte d'une offre à partir des paragraphes d'un fichier : une ligne par
 * paragraphe, une ligne vide avant un titre, une puce devant un élément de
 * liste. Rien n'est retiré ni reformulé.
 */
export function textFromParagraphs(paragraphs: readonly ImportedParagraph[]): string {
  return paragraphs
    .filter((p) => p.text.trim() !== "")
    .map((p, i) => {
      const line = p.listItem && !BULLET.test(p.text) ? `• ${p.text.trim()}` : p.text.trim();
      return p.heading !== null && i > 0 ? `\n${line}` : line;
    })
    .join("\n");
}

/** Nombre de mots, pour situer la longueur d'une offre dans la liste. */
export const wordCount = (text: string) => text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
