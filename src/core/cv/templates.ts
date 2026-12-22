/**
 * Modèles de mise en page proposés (D-022). Le contenu est le même pour tous :
 * seul l'aspect change, et éventuellement l'ordre conseillé des rubriques.
 */
import { CV_TEMPLATES, type CvSectionKind, type CvTemplate } from "../../lib/ipc";

export interface TemplateInfo {
  id: CvTemplate;
  name: string;
  /** Pour qui, en une phrase. */
  summary: string;
  /** « safe » : une colonne, lu sans difficulté par les ATS ; « caution » : mise en page plus graphique. */
  atsLevel: "safe" | "caution";
  /** Ordre conseillé des rubriques, s'il diffère de l'ordre habituel. */
  recommendedOrder: readonly CvSectionKind[] | null;
}

/** Ordre conseillé « Étudiant / Junior » : identique à `db::cv::JUNIOR_ORDER` côté Rust. */
export const JUNIOR_ORDER: readonly CvSectionKind[] = [
  "summary",
  "education",
  "projects",
  "experience",
  "skills",
  "certifications",
  "languages",
];

const INFO: Record<CvTemplate, TemplateInfo> = {
  ats_minimal: {
    id: "ats_minimal",
    name: "ATS minimaliste",
    summary: "Une colonne, titres classiques, rien qui gêne la lecture par un logiciel de recrutement. Le choix le plus sûr.",
    atsLevel: "safe",
    recommendedOrder: null,
  },
  modern: {
    id: "modern",
    name: "Professionnel moderne",
    summary: "Titres de rubrique dans une marge à gauche, nom en grand caractère à empattements. Plus élégant, un peu moins compact.",
    atsLevel: "caution",
    recommendedOrder: null,
  },
  junior: {
    id: "junior",
    name: "Étudiant / Junior",
    summary: "Compact, pour tenir sur une page : formation et projets en tête, compétences et langues en ligne.",
    atsLevel: "safe",
    recommendedOrder: JUNIOR_ORDER,
  },
  technical: {
    id: "technical",
    name: "Technique / Ingénierie",
    summary: "Une colonne : compétences et outils juste après la présentation, en ligne, puis expériences et projets.",
    atsLevel: "safe",
    recommendedOrder: ["summary", "skills", "experience", "projects", "certifications", "education", "languages"],
  },
  management: {
    id: "management",
    name: "Management / GRC",
    summary: "Une colonne, titres en capitales à empattements : expériences, puis certifications et compétences de gouvernance, risques, conformité.",
    atsLevel: "safe",
    recommendedOrder: ["summary", "experience", "certifications", "skills", "education", "projects", "languages"],
  },
  experienced: {
    id: "experienced",
    name: "Expérience confirmée",
    summary: "Une colonne : les expériences d'abord, l'organisme en tête de chaque entrée ; la formation passe après.",
    atsLevel: "safe",
    recommendedOrder: ["summary", "experience", "skills", "certifications", "education", "projects", "languages"],
  },
  international: {
    id: "international",
    name: "International",
    summary: "Une colonne sobre, ordre des CV anglophones, sans photo ni date de naissance. À utiliser avec la langue anglaise.",
    atsLevel: "safe",
    recommendedOrder: ["summary", "experience", "education", "skills", "certifications", "languages", "projects"],
  },
};

/** Dans l'ordre de présentation ; le premier est le modèle par défaut. */
export const TEMPLATES: readonly TemplateInfo[] = CV_TEMPLATES.map((id) => INFO[id]);

export const DEFAULT_TEMPLATE: CvTemplate = "ats_minimal";

export const templateInfo = (id: CvTemplate): TemplateInfo => INFO[id];

/** Avertissement affiché pour un modèle plus graphique (§6 de la spécification). */
export const CAUTION_NOTICE =
  "Ce modèle place les titres de rubrique dans une colonne à gauche. Les logiciels de recrutement récents le lisent correctement, mais certains plus anciens peuvent mélanger l'ordre du texte. Si vous déposez votre CV sur un site d'offres, préférez « ATS minimaliste ».";
