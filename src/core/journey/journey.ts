/**
 * Parcours guidé en neuf étapes (§10.3, L23, D-039). L'état de chaque étape se
 * lit dans les données (offre, exigences, CV) quand c'est possible ; sinon,
 * l'utilisateur la marque lui-même comme faite. Rien n'est enregistré ici que
 * l'offre suivie et ces marques : le travail reste dans les écrans habituels,
 * enregistrés au fil de la saisie.
 */
import { z } from "zod";
import type { CvListItem, JobOffer } from "../../lib/ipc";

export const STEP_COUNT = 9;
export type StepNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface StepInfo {
  n: StepNumber;
  title: string;
  /** Ce que l'étape demande, en une phrase. */
  text: string;
  /** L'état se lit dans les données ; sinon, c'est l'utilisateur qui la marque. */
  derived: boolean;
}

export const STEPS: readonly StepInfo[] = [
  { n: 1, title: "Choisir le poste", text: "Le poste visé est l'intitulé de l'offre. Choisissez-en une, ou ajoutez-la dans Offres.", derived: true },
  { n: 2, title: "Choisir le contrat", text: "Indiquez le type de contrat de l'offre (stage, alternance, CDI…).", derived: true },
  { n: 3, title: "Ajouter l'offre", text: "Le texte de l'annonce, collé ou importé.", derived: true },
  { n: 4, title: "Analyser l'offre", text: "Vérifiez les exigences repérées dans l'annonce, et corrigez-les si besoin.", derived: true },
  { n: 5, title: "Examiner les correspondances", text: "Ce que votre profil prouve, ce qui manque, et le score calculé.", derived: false },
  { n: 6, title: "Générer le CV", text: "Un CV préparé pour cette offre, proposition par proposition.", derived: true },
  { n: 7, title: "Personnaliser le modèle", text: "Modèle, taille du texte, marges et couleur, dans l'éditeur du CV.", derived: false },
  { n: 8, title: "Contrôler le CV", text: "Le contrôle ATS de l'éditeur, face à cette offre.", derived: false },
  { n: 9, title: "Exporter", text: "PDF ou Word, depuis l'aperçu du CV.", derived: false },
];

/** Ce qui est gardé entre deux sessions : l'offre suivie et les étapes marquées à la main, par offre. */
const savedSchema = z.object({
  offerId: z.string().max(64).nullable(),
  marks: z.record(z.string().max(64), z.array(z.number().int().min(1).max(STEP_COUNT)).max(STEP_COUNT)),
});
export type JourneySaved = z.infer<typeof savedSchema>;
export const EMPTY: JourneySaved = { offerId: null, marks: {} };

/** Lit l'état gardé ; un contenu illisible ou modifié à la main est ignoré. */
export function readSaved(raw: string | null): JourneySaved {
  if (!raw) return EMPTY;
  try {
    const parsed = savedSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : EMPTY;
  } catch {
    return EMPTY;
  }
}

export type StepState = "done" | "todo" | "locked";

export interface Journey {
  offer: JobOffer | null;
  /** CV préparé pour l'offre, le plus récemment modifié. */
  cv: CvListItem | null;
  states: Record<StepNumber, StepState>;
  /** Première étape à faire ; `null` si tout est fait. */
  current: StepNumber | null;
  doneCount: number;
}

export function journeyOf(saved: JourneySaved, offers: readonly JobOffer[], cvList: readonly CvListItem[]): Journey {
  const offer = offers.find((o) => o.id === saved.offerId) ?? null;
  const cv = offer ? (cvList.find((c) => c.offerId === offer.id) ?? null) : null;
  const marks = new Set(offer ? (saved.marks[offer.id] ?? []) : []);
  const derived: Partial<Record<StepNumber, boolean>> = {
    1: offer !== null,
    2: offer?.contractType != null,
    3: (offer?.text.trim() ?? "") !== "",
    4: offer !== null && offer.reviewedAt !== null && !offer.reviewStale && offer.requirementCount > 0,
    6: cv !== null,
  };
  const states = {} as Record<StepNumber, StepState>;
  for (const s of STEPS) {
    const needs = s.n === 1 ? true : s.n <= 6 ? offer !== null : cv !== null;
    states[s.n] = !needs ? "locked" : (s.derived ? derived[s.n] : marks.has(s.n)) ? "done" : "todo";
  }
  const current = STEPS.find((s) => states[s.n] !== "done")?.n ?? null;
  return { offer, cv, states, current, doneCount: STEPS.filter((s) => states[s.n] === "done").length };
}

/** Marque (ou démarque) une étape faite à la main, pour l'offre suivie. */
export function toggleMark(saved: JourneySaved, n: StepNumber, done: boolean): JourneySaved {
  if (!saved.offerId) return saved;
  const current = new Set(saved.marks[saved.offerId] ?? []);
  if (done) current.add(n);
  else current.delete(n);
  return { ...saved, marks: { ...saved.marks, [saved.offerId]: [...current].sort() } };
}
