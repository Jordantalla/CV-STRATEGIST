/** Libellés partagés par les objectifs et les offres d'emploi. */
import type { CONTRACT_TYPES, EXPERIENCE_LEVELS } from "../../lib/ipc";

export const CONTRACT_LABEL: Record<(typeof CONTRACT_TYPES)[number], string> = {
  internship: "Stage",
  apprenticeship: "Alternance",
  permanent: "CDI",
  fixed_term: "CDD",
  temporary: "Intérim",
  freelance: "Indépendant",
  student_job: "Emploi étudiant",
};

export const LEVEL_LABEL: Record<(typeof EXPERIENCE_LEVELS)[number], string> = {
  student: "Étudiant",
  junior: "Junior",
  intermediate: "Intermédiaire",
  senior: "Confirmé",
  expert: "Expert",
};
