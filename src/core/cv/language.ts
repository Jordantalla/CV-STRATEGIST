/**
 * Langue d'un CV (L28, D-041) : libellés fixes en français ou en anglais.
 * Les textes de l'utilisateur ne sont jamais traduits : seuls les titres par
 * défaut, les mois, les statuts et les mentions fixes changent.
 */
import type { CvLanguage, CvSectionKind } from "../../lib/ipc";
import { MONTHS } from "../profile/dates";
import type { CvDraft } from "./resolve";

export const LANGUAGE_NAME: Record<CvLanguage, string> = { fr: "Français", en: "Anglais" };

/** Titres habituels des rubriques, dans l'ordre par défaut : identiques à `db::cv::DEFAULT_SECTIONS`. */
export const SECTION_TITLES: Record<CvLanguage, readonly [CvSectionKind, string][]> = {
  fr: [
    ["summary", "Profil"],
    ["experience", "Expérience professionnelle"],
    ["education", "Formation"],
    ["projects", "Projets"],
    ["certifications", "Certifications"],
    ["skills", "Compétences"],
    ["languages", "Langues"],
  ],
  en: [
    ["summary", "Summary"],
    ["experience", "Professional Experience"],
    ["education", "Education"],
    ["projects", "Projects"],
    ["certifications", "Certifications"],
    ["skills", "Skills"],
    ["languages", "Languages"],
  ],
};

const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Mentions fixes écrites sur le CV. */
export interface CvWords {
  months: readonly string[];
  /** Fin d'une période en cours : « aujourd'hui », « Present ». */
  now: string;
  /** Statut seul : « En cours », « In progress ». */
  inProgress: string;
  /** Après une date : « – en cours », « – in progress ». */
  ongoing: string;
  interrupted: string;
  interruptedAfter: string;
  planned: string;
  native: string;
  tools: string;
  technologies: string;
  personalProject: string;
  academicProject: string;
  inDevelopment: string;
  abandoned: string;
}

export const CV_WORDS: Record<CvLanguage, CvWords> = {
  fr: {
    months: MONTHS,
    now: "aujourd'hui",
    inProgress: "En cours",
    ongoing: "en cours",
    interrupted: "Interrompue",
    interruptedAfter: "(interrompue)",
    planned: "Prévue",
    native: "langue maternelle",
    tools: "Outils",
    technologies: "Technologies",
    personalProject: "Projet personnel",
    academicProject: "Projet académique",
    inDevelopment: "En cours de développement",
    abandoned: "Interrompu",
  },
  en: {
    months: EN_MONTHS,
    now: "Present",
    inProgress: "In progress",
    ongoing: "in progress",
    interrupted: "Discontinued",
    interruptedAfter: "(discontinued)",
    planned: "Planned",
    native: "native",
    tools: "Tools",
    technologies: "Technologies",
    personalProject: "Personal project",
    academicProject: "Academic project",
    inDevelopment: "In development",
    abandoned: "Discontinued",
  },
};

/** « mars 2023 », « March 2023 », « 2023 ». */
export function dateIn(iso: string, words: CvWords): string {
  const [year, month] = iso.split("-");
  return month ? `${words.months[Number(month) - 1] ?? ""} ${year}`.trim() : (year ?? "");
}

/**
 * Change la langue du CV : les titres de rubrique restés ceux par défaut
 * suivent ; un titre modifié par l'utilisateur est gardé tel quel.
 */
export function withLanguage(d: CvDraft, language: CvLanguage): CvDraft {
  if (d.language === language) return d;
  const from = new Map(SECTION_TITLES[d.language]);
  const to = new Map(SECTION_TITLES[language]);
  return {
    ...d,
    language,
    sections: d.sections.map((s) => (s.title.trim() === from.get(s.kind) ? { ...s, title: to.get(s.kind) ?? s.title } : s)),
  };
}
