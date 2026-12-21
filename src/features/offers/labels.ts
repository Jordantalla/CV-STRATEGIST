/** Libellés des exigences d'une offre (§4.4). */
import type { Importance, RequirementCategory } from "../../lib/ipc";

export const IMPORTANCE_LABEL: Record<Importance, string> = {
  mandatory: "Obligatoire",
  desired: "Souhaitée",
  complementary: "Complémentaire",
  to_confirm: "À confirmer",
};

export const CATEGORY_LABEL: Record<RequirementCategory, string> = {
  skill: "Compétence",
  tool: "Outil",
  technology: "Technologie",
  certification: "Certification",
  degree: "Diplôme",
  experience: "Expérience",
  language: "Langue",
  quality: "Qualité",
  mission: "Mission",
};

export const GROUP_TITLE: Record<RequirementCategory | "added", string> = {
  added: "Ajoutées à l'instant",
  skill: "Compétences",
  tool: "Outils",
  technology: "Technologies",
  certification: "Certifications et permis",
  degree: "Diplômes",
  experience: "Expérience",
  language: "Langues",
  quality: "Qualités",
  mission: "Missions",
};

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** « 12 exigences : 4 obligatoires, 2 souhaitées, 6 à confirmer ». */
export function requirementSummary(c: Record<Importance, number>): string {
  const total = c.mandatory + c.desired + c.complementary + c.to_confirm;
  if (total === 0) return "Aucune exigence";
  const parts = [
    c.mandatory > 0 && plural(c.mandatory, "obligatoire", "obligatoires"),
    c.desired > 0 && plural(c.desired, "souhaitée", "souhaitées"),
    c.complementary > 0 && plural(c.complementary, "complémentaire", "complémentaires"),
    c.to_confirm > 0 && `${c.to_confirm} à confirmer`,
  ].filter(Boolean);
  return `${plural(total, "exigence", "exigences")} : ${parts.join(", ")}`;
}
