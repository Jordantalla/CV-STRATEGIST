/**
 * Vérification des exigences d'une offre : réunit l'analyse du texte et ce que
 * l'utilisateur avait déjà vérifié, puis contrôle avant l'enregistrement.
 */
import type { Importance, JobOffer, OfferReviewInput, Requirement, RequirementCategory } from "../../lib/ipc";
import { foldSame, LABEL_MAX, REQUIREMENTS_MAX, type Found, type OfferAnalysis } from "./analyze";

export interface ReviewRow extends Requirement {
  key: string;
  /** Rubrique d'affichage : fixe pendant la vérification, pour que la ligne ne saute pas. */
  group: RequirementCategory | "added";
  /** Mots de l'offre qui justifient l'importance (analyse du moment seulement). */
  cue: string | null;
}

export const INFO_KEYS = ["company", "location", "contractType", "experienceLevel"] as const;
export type InfoKey = (typeof INFO_KEYS)[number];

export interface ReviewDraft {
  info: Record<InfoKey, string>;
  /** Phrase de l'offre pour une valeur proposée ; absente si elle était déjà saisie. */
  infoQuote: Partial<Record<InfoKey, string>>;
  rows: ReviewRow[];
}

const same = (r: { category: string; label: string }) => `${r.category}|${foldSame(r.label.trim())}`;

/** Ce qui est enregistré, sans nouvelle analyse. */
export function draftFromSaved(offer: JobOffer, saved: readonly Requirement[]): ReviewDraft {
  return {
    info: {
      company: offer.company ?? "",
      location: offer.location ?? "",
      contractType: offer.contractType ?? "",
      experienceLevel: offer.experienceLevel ?? "",
    },
    infoQuote: {},
    rows: saved.map((r, i) => ({ ...r, key: `s${i}`, group: r.category, cue: null })),
  };
}

/**
 * Nouvelle analyse : l'importance corrigée et les ajouts de l'utilisateur sont
 * repris ; une exigence trouvée par l'analyse et disparue du texte s'en va.
 * Une information déjà saisie n'est jamais remplacée.
 */
export function draftFromAnalysis(offer: JobOffer, saved: readonly Requirement[], analysis: OfferAnalysis): ReviewDraft {
  const draft = draftFromSaved(offer, []);
  for (const key of INFO_KEYS) {
    const found: Found<string> | null = analysis[key];
    if (draft.info[key] === "" && found) {
      draft.info[key] = found.value;
      draft.infoQuote[key] = found.quote;
    }
  }
  const before = new Map(saved.map((r) => [same(r), r]));
  const taken = new Set<string>();
  const rows: ReviewRow[] = analysis.requirements.map((r, i) => {
    const old = before.get(same(r));
    taken.add(same(r));
    const changed = old !== undefined && old.importance !== r.importance;
    return {
      ...r,
      key: `a${i}`,
      group: r.category,
      importance: old ? old.importance : r.importance,
      origin: old?.origin ?? "rule",
      cue: changed ? null : r.cue,
    };
  });
  const own = saved.filter((r) => r.origin === "user" && !taken.has(same(r)));
  // Vos ajouts d'abord : la limite ne doit jamais les retirer.
  const kept = rows.slice(0, Math.max(0, REQUIREMENTS_MAX - own.length));
  return { ...draft, rows: [...own.map((r, i) => ({ ...r, key: `u${i}`, group: r.category, cue: null })), ...kept] };
}

export type RowError = "required" | "too_long";

export function rowErrors(rows: readonly ReviewRow[]): Map<string, RowError> {
  const errors = new Map<string, RowError>();
  for (const r of rows) {
    const n = [...r.label.trim()].length;
    if (n === 0) errors.set(r.key, "required");
    else if (n > LABEL_MAX) errors.set(r.key, "too_long");
  }
  return errors;
}

export function toInput(offer: JobOffer, draft: ReviewDraft): OfferReviewInput {
  return {
    company: draft.info.company.trim() || null,
    location: draft.info.location.trim() || null,
    contractType: (draft.info.contractType || null) as OfferReviewInput["contractType"],
    experienceLevel: (draft.info.experienceLevel || null) as OfferReviewInput["experienceLevel"],
    text: offer.text,
    requirements: draft.rows.map(({ category, label, importance, origin, quote }) => ({ category, label: label.trim(), importance, origin, quote })),
  };
}

export function countByImportance(rows: readonly ReviewRow[]): Record<Importance, number> {
  const counts: Record<Importance, number> = { mandatory: 0, desired: 0, complementary: 0, to_confirm: 0 };
  for (const r of rows) if (r.importance) counts[r.importance] += 1;
  return counts;
}
