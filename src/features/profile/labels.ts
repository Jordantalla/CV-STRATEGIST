/**
 * Libellés des valeurs du profil maître, partagés par les pages du profil et
 * l'écran de revue de l'import (L11) : un seul endroit à modifier.
 */
import type { Certification, EducationStatus, ExperienceKind, Project, Skill } from "../../lib/ipc";
import { CEFR_LEVELS, OVERALL_LEVELS } from "../../lib/ipc";

export const EXPERIENCE_KIND_LABEL: Record<ExperienceKind, string> = {
  job: "Expérience professionnelle",
  internship: "Stage",
  apprenticeship: "Alternance",
  academic_project: "Projet académique",
  personal_project: "Projet personnel",
  volunteer: "Bénévolat",
  freelance: "Mission indépendante",
};

export const EDUCATION_STATUS_OPTIONS: { value: EducationStatus; label: string }[] = [
  { value: "obtained", label: "Obtenu" },
  { value: "in_progress", label: "En cours" },
  { value: "interrupted", label: "Interrompu" },
];
export const EDUCATION_STATUS_LABEL = Object.fromEntries(EDUCATION_STATUS_OPTIONS.map((o) => [o.value, o.label])) as Record<EducationStatus, string>;

type CertificationStatus = Certification["status"];
export const CERTIFICATION_STATUS_OPTIONS: { value: CertificationStatus; label: string }[] = [
  { value: "obtained", label: "Obtenue" },
  { value: "in_progress", label: "En cours" },
  { value: "planned", label: "Prévue" },
];
export const CERTIFICATION_STATUS_LABEL = Object.fromEntries(CERTIFICATION_STATUS_OPTIONS.map((o) => [o.value, o.label])) as Record<CertificationStatus, string>;

type ProjectKind = Project["kind"];
export const PROJECT_KIND_OPTIONS: { value: ProjectKind; label: string }[] = [
  { value: "personal", label: "Projet personnel" },
  { value: "academic", label: "Projet académique" },
];
export const PROJECT_KIND_LABEL = Object.fromEntries(PROJECT_KIND_OPTIONS.map((o) => [o.value, o.label])) as Record<ProjectKind, string>;
export const PROJECT_STATUS_LABEL: Record<NonNullable<Project["status"]>, string> = {
  in_development: "En développement",
  completed: "Terminé",
  abandoned: "Abandonné",
};

export const SKILL_CATEGORY_LABEL: Record<Skill["category"], string> = {
  technical: "Compétences techniques",
  it: "Compétences informatiques",
  business: "Compétences métier",
  organizational: "Compétences organisationnelles",
  behavioral: "Compétences comportementales",
};
export const MASTERY_OPTIONS: { value: Skill["masteryStatus"]; label: string }[] = [
  { value: "theoretical", label: "Étudiée théoriquement" },
  { value: "lab", label: "Pratiquée en laboratoire" },
  { value: "project", label: "Utilisée en projet" },
  { value: "professional", label: "Utilisée professionnellement" },
  { value: "learning", label: "En cours d'apprentissage" },
];
export const MASTERY_LABEL = Object.fromEntries(MASTERY_OPTIONS.map((o) => [o.value, o.label])) as Record<Skill["masteryStatus"], string>;

type Cefr = (typeof CEFR_LEVELS)[number];
export type OverallLevel = (typeof OVERALL_LEVELS)[number];
/** Intitulés officiels des niveaux du CECRL. */
export const CEFR_NAME: Record<Cefr, string> = {
  C2: "Maîtrise",
  C1: "Autonome",
  B2: "Avancé ou indépendant",
  B1: "Niveau seuil",
  A2: "Intermédiaire ou de survie",
  A1: "Introductif ou découverte",
};
export const overallLabel = (l: OverallLevel) => (l === "native" ? "Langue maternelle" : `${l} — ${CEFR_NAME[l]}`);
