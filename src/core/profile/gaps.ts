/**
 * Informations à compléter (cahier des charges §15.8) : ce qui manque se
 * déduit des données, sans rien inventer ni rien imposer. Chaque point dit
 * ce qui manque et où ; rien n'est stocké (les données font foi).
 */
import type { Certification, Education, Experience, Language, Profile, Project, Rubric, Skill } from "../../lib/ipc";

export interface Gap {
  rubric: Rubric;
  /** Entrée concernée ; `null` : la rubrique entière ou l'identité. */
  entityId: string | null;
  /** Intitulé de l'entrée, pour s'y retrouver. */
  entity: string | null;
  text: string;
}

export interface ProfileData {
  profile: Profile;
  education: Education[];
  experiences: Experience[];
  skills: Skill[];
  certifications: Certification[];
  projects: Project[];
  languages: Language[];
}

/** Libellés et ordre des rubriques : ceux des onglets du profil. */
export const RUBRIC_LABEL: Record<Rubric, string> = {
  identity: "Identité",
  education: "Formations",
  experience: "Expériences",
  skill: "Compétences",
  certification: "Certifications",
  project: "Projets",
  language: "Langues",
};

export const RUBRIC_ROUTE = {
  identity: "profil",
  education: "profil/formations",
  experience: "profil/experiences",
  skill: "profil/competences",
  certification: "profil/certifications",
  project: "profil/projets",
  language: "profil/langues",
} as const satisfies Record<Rubric, string>;

/** Organisation attendue pour ces types (un projet personnel n'en a pas forcément). */
const NEEDS_ORGANIZATION = new Set(["job", "internship", "apprenticeship", "freelance"]);

const educationLabel = (e: Education) => e.degree ?? e.institution;
const experienceLabel = (e: Experience) => (e.organization ? `${e.title} — ${e.organization}` : e.title);

export function profileGaps(d: ProfileData): Gap[] {
  const gaps: Gap[] = [];
  const add = (rubric: Rubric, text: string, entry?: { id: string; label: string }) =>
    gaps.push({ rubric, entityId: entry?.id ?? null, entity: entry?.label ?? null, text });

  const p = d.profile;
  const c = p.contacts;
  if (!p.firstName || !p.lastName) add("identity", "Nom et prénom à indiquer.");
  if (!c.email) add("identity", "Adresse e-mail à indiquer.");
  if (!c.phone) add("identity", "Téléphone à indiquer.");
  if (!c.city) add("identity", "Ville à indiquer.");
  if (!p.headline) add("identity", "Titre du profil à indiquer (le poste ou le domaine visé, en une ligne).");
  if (!p.availability) add("identity", "Disponibilité à préciser.");
  if (!p.mobility) add("identity", "Mobilité à préciser.");

  if (d.education.length === 0) add("education", "Aucune formation enregistrée.");
  for (const e of d.education) {
    const entry = { id: e.id, label: educationLabel(e) };
    if (!e.degree) add("education", "Libellé exact du diplôme à indiquer.", entry);
    if (e.status === "obtained" && !e.endDate) add("education", "Date d'obtention à indiquer.", entry);
    if (e.status === "in_progress" && !e.startDate) add("education", "Date de début à indiquer.", entry);
    if (e.status === "interrupted" && !e.startDate && !e.endDate) add("education", "Dates à indiquer.", entry);
  }

  if (d.experiences.length === 0) add("experience", "Aucune expérience enregistrée.");
  for (const e of d.experiences) {
    const entry = { id: e.id, label: experienceLabel(e) };
    if (NEEDS_ORGANIZATION.has(e.kind) && !e.organization) add("experience", "Organisation à indiquer.", entry);
    if (!e.startDate) add("experience", "Date de début à indiquer.", entry);
    if (!e.isCurrent && !e.endDate) add("experience", "Date de fin à indiquer, ou « en cours ».", entry);
    if (e.items.length === 0) add("experience", "Missions ou réalisations à détailler.", entry);
  }

  if (d.skills.length === 0) add("skill", "Aucune compétence enregistrée.");
  for (const s of d.skills) {
    if (s.evidence.length === 0)
      add("skill", "Aucun justificatif : reliez-la à une expérience, un projet, une formation ou une certification.", { id: s.id, label: s.name });
  }

  for (const c of d.certifications) {
    if (c.status === "obtained" && !c.date) add("certification", "Date d'obtention à indiquer.", { id: c.id, label: c.name });
  }

  for (const p of d.projects) {
    if (!p.goal && !p.description) add("project", "Objectif ou description à indiquer.", { id: p.id, label: p.name });
  }

  if (d.languages.length === 0) add("language", "Aucune langue enregistrée (votre langue maternelle compte aussi).");
  for (const l of d.languages) {
    if (!l.overallLevel && !l.listening && !l.speaking && !l.reading && !l.writing)
      add("language", "Niveau à préciser (CECRL : A1 à C2), ou « langue maternelle ».", { id: l.id, label: l.name });
  }

  return gaps;
}

/** Intitulé d'une entrée d'après son identifiant, pour les notes rattachées. */
export function entityLabel(d: ProfileData, rubric: Rubric, id: string): string | null {
  switch (rubric) {
    case "identity":
      return null;
    case "education": {
      const e = d.education.find((x) => x.id === id);
      return e ? educationLabel(e) : null;
    }
    case "experience": {
      const e = d.experiences.find((x) => x.id === id);
      return e ? experienceLabel(e) : null;
    }
    case "skill":
      return d.skills.find((x) => x.id === id)?.name ?? null;
    case "certification":
      return d.certifications.find((x) => x.id === id)?.name ?? null;
    case "project":
      return d.projects.find((x) => x.id === id)?.name ?? null;
    case "language":
      return d.languages.find((x) => x.id === id)?.name ?? null;
  }
}
