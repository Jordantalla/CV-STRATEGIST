/**
 * Contrôles ATS de base (L12, D-027) : structure, coordonnées, titres de
 * rubriques, dates et texte extrait du CV **final** (contenu résolu, tel qu'il
 * sera exporté). Module pur, testé à part.
 *
 * Le score obtenu est un indicateur de qualité structurelle, calculé par des
 * règles explicites : jamais une probabilité d'embauche, ni le score d'un
 * logiciel de recrutement réel (§4.5, §7.5).
 */
import type { CvRenderData, CvSaveInput, CvSection, CvSectionKind } from "../../lib/ipc";
import { SECTION_LABEL } from "../cv/resolve";
import { templateInfo } from "../cv/templates";
import { before, findDates, thisMonth } from "../import/dates";
import { headingOf, type Rubric } from "../import/parse";
import { isEmail, isPhone, type ExtractionReport } from "./extraction";

export type Severity = "blocking" | "warning" | "suggestion";
export type Category = "contacts" | "sections" | "titles" | "dates" | "layout" | "text";

export interface Finding {
  /** Identifiant stable de la règle (tests, regroupement). */
  rule: string;
  severity: Severity;
  category: Category;
  /** Ce qui ne va pas, en clair. */
  message: string;
  /** Ce que l'utilisateur peut faire. */
  action: string;
  /** Rubrique concernée, pour y mener l'utilisateur. */
  section?: CvSectionKind;
}

export interface DetectedSection {
  kind: CvSectionKind;
  title: string;
  /** Présente sur le CV (cochée et non vide). */
  shown: boolean;
  /** Titre reconnu par le dictionnaire des titres usuels. */
  conventional: boolean;
}

export interface AtsAudit {
  /** 0 à 100 : qualité structurelle, selon les règles ci-dessous. */
  score: number;
  findings: Finding[];
  sections: DetectedSection[];
  /** Le texte extrait du PDF a été contrôlé (relecture faite). */
  textChecked: boolean;
}

export interface AuditInput {
  draft: Pick<CvSaveInput, "template" | "sections">;
  render: CvRenderData;
  /** Nombre de pages de l'aperçu, s'il est connu. */
  pageCount?: number | null;
  /** Rapport de relecture du PDF, s'il a été fait. */
  extraction?: ExtractionReport | null;
  /** Mois courant « AAAA-MM » (tests). */
  now?: string;
}

/** Pénalité par gravité : un bloquant pèse lourd, une suggestion presque rien. */
export const PENALTY: Record<Severity, number> = { blocking: 25, warning: 8, suggestion: 2 };

/** Rubrique du dictionnaire attendue pour chaque rubrique du CV. */
const EXPECTED_RUBRIC: Record<CvSectionKind, Rubric[]> = {
  summary: ["summary", "objective"],
  experience: ["experience"],
  education: ["education"],
  projects: ["projects"],
  certifications: ["certifications"],
  skills: ["skills"],
  languages: ["languages"],
};

/** Associe chaque rubrique cochée à sa section rendue (une rubrique vide n'est pas rendue). */
export function pairSections(draft: AuditInput["draft"], render: CvRenderData): { kind: CvSectionKind; title: string; rendered: CvSection | null }[] {
  let next = 0;
  return draft.sections
    .filter((s) => s.included)
    .map((s) => {
      const title = s.title.trim() || SECTION_LABEL[s.kind];
      const at = render.sections.findIndex((r, i) => i >= next && r.title === title);
      if (at < 0) return { kind: s.kind, title, rendered: null };
      next = at + 1;
      return { kind: s.kind, title, rendered: render.sections[at] ?? null };
    });
}

/** Clé de tri d'une période : fin (ou aujourd'hui), à défaut début. `null` : pas de date. */
function periodKey(period: string, now: string): { start: string | null; end: string | null; current: boolean } | null {
  const found = findDates(period);
  if (!found) return null;
  return { start: found.start, end: found.isCurrent ? now : found.end, current: found.isCurrent };
}

export function auditCv(input: AuditInput): AtsAudit {
  const { draft, render, extraction } = input;
  const now = input.now ?? thisMonth();
  const findings: Finding[] = [];
  const add = (f: Finding) => findings.push(f);
  const paired = pairSections(draft, render);
  const shown = (kind: CvSectionKind) => paired.some((p) => p.kind === kind && p.rendered !== null);

  // --- Coordonnées ---------------------------------------------------------------
  const contacts = render.person.contacts;
  if (!render.person.name.trim()) {
    add({ rule: "name_missing", severity: "blocking", category: "contacts", message: "Le nom n'apparaît pas en tête du CV.", action: "Indiquez votre prénom et votre nom dans Identité." });
  }
  if (!contacts.some(isEmail)) {
    add({
      rule: "email_missing",
      severity: "blocking",
      category: "contacts",
      message: "Aucune adresse e-mail n'est affichée : le recruteur ne peut pas vous répondre, et l'ATS ne remplit pas ce champ.",
      action: "Cochez « Adresse e-mail » dans Coordonnées affichées (ou renseignez-la dans Identité).",
    });
  }
  if (!contacts.some(isPhone)) {
    add({
      rule: "phone_missing",
      severity: "warning",
      category: "contacts",
      message: "Aucun numéro de téléphone n'est affiché.",
      action: "Cochez « Téléphone » dans Coordonnées affichées, si vous souhaitez être appelé.",
    });
  }
  if (!contacts.some((c) => !isEmail(c) && !isPhone(c) && !/\.[a-z]{2,}(\/|$)/i.test(c))) {
    add({
      rule: "city_missing",
      severity: "suggestion",
      category: "contacts",
      message: "Aucune ville n'est affichée : beaucoup d'ATS filtrent les candidatures par lieu.",
      action: "Cochez « Ville » dans Coordonnées affichées.",
    });
  }
  if (!render.person.headline?.trim()) {
    add({
      rule: "headline_missing",
      severity: "suggestion",
      category: "contacts",
      message: "Pas d'intitulé sous le nom : il aide l'ATS et le recruteur à situer votre candidature.",
      action: "Ajoutez un intitulé professionnel dans Identité (exemple : Analyste GRC junior).",
    });
  }

  // --- Rubriques importantes ---------------------------------------------------------
  if (!shown("experience") && !shown("projects")) {
    add({
      rule: "experience_missing",
      severity: "blocking",
      category: "sections",
      message: "Ni expérience ni projet n'apparaît sur le CV : c'est la rubrique que les ATS analysent en priorité.",
      action: "Ajoutez une expérience (stage, alternance, emploi, bénévolat) ou un projet à la rubrique correspondante.",
      section: "experience",
    });
  } else if (!shown("experience")) {
    add({
      rule: "experience_only_projects",
      severity: "suggestion",
      category: "sections",
      message: "Aucune rubrique Expériences : vos projets la remplacent, ce qui convient pour un premier emploi.",
      action: "Ajoutez un stage, un emploi étudiant ou du bénévolat s'il y en a.",
      section: "experience",
    });
  }
  if (!shown("education")) {
    add({ rule: "education_missing", severity: "warning", category: "sections", message: "Aucune formation n'apparaît sur le CV.", action: "Ajoutez au moins votre dernière formation.", section: "education" });
  }
  if (!shown("skills")) {
    add({
      rule: "skills_missing",
      severity: "warning",
      category: "sections",
      message: "Aucune rubrique Compétences : c'est là que les ATS cherchent les mots-clés de l'offre.",
      action: "Ajoutez vos principales compétences et outils.",
      section: "skills",
    });
  }
  // Une rubrique importante déjà signalée absente ne l'est pas une seconde fois comme « vide ».
  const reported = new Set(findings.flatMap((f) => (f.category === "sections" && f.section ? [f.section] : [])));
  if (findings.some((f) => f.rule === "experience_missing")) reported.add("projects");
  for (const p of paired) {
    if (p.rendered === null && !reported.has(p.kind)) {
      add({
        rule: "section_empty",
        severity: "warning",
        category: "sections",
        message: `La rubrique « ${p.title} » est cochée mais vide : elle n'apparaît pas sur le CV.`,
        action: p.kind === "summary" ? "Rédigez un résumé de carrière dans Identité, ou décochez la rubrique." : "Ajoutez-y des éléments, ou décochez-la.",
        section: p.kind,
      });
    }
  }

  // --- Titres ---------------------------------------------------------------------------
  const sections: DetectedSection[] = paired.map((p) => {
    const rubric = headingOf(p.title, true);
    return { kind: p.kind, title: p.title, shown: p.rendered !== null, conventional: rubric !== null && EXPECTED_RUBRIC[p.kind].includes(rubric) };
  });
  for (const s of sections) {
    if (s.shown && !s.conventional) {
      add({
        rule: "title_unconventional",
        severity: "warning",
        category: "titles",
        message: `Le titre « ${s.title} » n'est pas un titre usuel : un ATS risque de ne pas reconnaître la rubrique.`,
        action: `Préférez un titre classique, par exemple « ${SECTION_LABEL[s.kind]} ».`,
        section: s.kind,
      });
    }
  }
  const seen = new Map<string, CvSectionKind>();
  for (const s of sections.filter((x) => x.shown)) {
    const key = s.title.toLocaleLowerCase("fr");
    if (seen.has(key)) {
      add({ rule: "title_duplicate", severity: "warning", category: "titles", message: `Deux rubriques portent le titre « ${s.title} ».`, action: "Donnez à chaque rubrique un titre différent.", section: s.kind });
    }
    seen.set(key, s.kind);
  }

  // --- Dates et chronologie ----------------------------------------------------------------
  for (const p of paired) {
    if ((p.kind !== "experience" && p.kind !== "education") || p.rendered?.kind !== "entries") continue;
    const keys = p.rendered.entries.map((e) => ({ title: e.title, key: periodKey(e.period, now) }));
    const undated = keys.filter((k) => k.key === null);
    if (undated.length > 0) {
      add({
        rule: "date_missing",
        severity: "warning",
        category: "dates",
        message: `Sans date dans « ${p.title} » : ${undated.map((k) => `« ${k.title} »`).join(", ")}. Un ATS calcule la durée d'expérience à partir des dates.`,
        action: "Indiquez au moins l'année de début ou de fin dans votre profil.",
        section: p.kind,
      });
    }
    for (const k of keys) {
      if (k.key?.start && k.key.end && !k.key.current && before(k.key.end, k.key.start)) {
        add({ rule: "date_order", severity: "blocking", category: "dates", message: `« ${k.title} » : la date de fin précède la date de début.`, action: "Corrigez les dates dans votre profil.", section: p.kind });
      }
      if (k.key?.start && before(now, k.key.start)) {
        add({ rule: "date_future", severity: "warning", category: "dates", message: `« ${k.title} » commence dans le futur.`, action: "Vérifiez la date de début, ou indiquez qu'il s'agit d'une expérience à venir.", section: p.kind });
      }
    }
    // Ordre antéchronologique : la plus récente d'abord (usage le plus répandu et le mieux lu).
    const dated = keys.filter((k): k is { title: string; key: NonNullable<typeof k.key> } => k.key !== null);
    const recency = dated.map((k) => k.key.end ?? k.key.start ?? "");
    const outOfOrder = recency.some((r, i) => i > 0 && before(recency[i - 1] as string, r));
    if (outOfOrder) {
      add({
        rule: "chronology",
        severity: "suggestion",
        category: "dates",
        message: `« ${p.title} » n'est pas dans l'ordre antéchronologique (la plus récente d'abord), le plus attendu par les ATS et les recruteurs.`,
        action: "Réordonnez les entrées de la rubrique, la plus récente en haut.",
        section: p.kind,
      });
    }
  }

  // --- Mise en page ----------------------------------------------------------------------------
  if (templateInfo(draft.template).atsLevel === "caution") {
    add({
      rule: "template_caution",
      severity: "warning",
      category: "layout",
      message: `Le modèle « ${templateInfo(draft.template).name} » place les titres dans une marge : certains ATS lisent mal ces mises en page.`,
      action: "Pour une candidature déposée en ligne, préférez le modèle « ATS minimaliste ». Relisez le PDF comme un ATS pour vérifier.",
    });
  }
  if (render.layout.fontSize < 10) {
    add({ rule: "font_small", severity: "suggestion", category: "layout", message: "Taille du texte inférieure à 10 pt : lisible à l'écran, plus difficile à l'impression.", action: "Choisissez 10 pt ou plus dans la mise en page." });
  }
  if (input.pageCount != null && input.pageCount > 2) {
    add({ rule: "too_long", severity: "warning", category: "layout", message: `Le CV fait ${input.pageCount} pages : au-delà de deux, il est rarement lu en entier.`, action: "Retirez les éléments les moins utiles pour le poste visé." });
  }

  // --- Texte extrait --------------------------------------------------------------------------
  if (extraction) {
    const lost = [...extraction.missing, ...extraction.accentsAltered, ...extraction.spacingAltered];
    if (extraction.pageCount > 0 && extraction.extractedText.trim() === "") {
      add({ rule: "text_none", severity: "blocking", category: "text", message: "Aucun texte n'a pu être extrait du PDF : un ATS n'y lirait rien.", action: "Exportez de nouveau le CV ; si le problème persiste, signalez-le." });
    } else if (lost.length > 0) {
      add({
        rule: "text_lost",
        severity: "blocking",
        category: "text",
        message: `${lost.length} passage(s) mal lus dans le PDF (absents, accents ou espaces altérés) : ${lost.slice(0, 3).map((f) => `« ${f.text} »`).join(", ")}${lost.length > 3 ? "…" : ""}.`,
        action: "Essayez le modèle « ATS minimaliste », puis relisez de nouveau.",
      });
    }
    if (extraction.outOfOrder.length > 0) {
      add({
        rule: "text_order",
        severity: "blocking",
        category: "text",
        message: `${extraction.outOfOrder.length} passage(s) lus dans le désordre : un ATS mélangerait des informations.`,
        action: "Essayez le modèle « ATS minimaliste », puis relisez de nouveau.",
      });
    }
    if (extraction.contactsOnFirstPage.email === false || extraction.contactsOnFirstPage.phone === false) {
      add({ rule: "contacts_page", severity: "blocking", category: "text", message: "Les coordonnées ne sont pas lisibles en première page.", action: "Vérifiez l'en-tête du CV et relisez de nouveau." });
    }
    if (extraction.linksMissing.length > 0) {
      add({ rule: "links", severity: "warning", category: "text", message: `Liens non cliquables dans le PDF : ${extraction.linksMissing.join(", ")}.`, action: "Vérifiez l'écriture de ces adresses dans Identité." });
    }
  }

  const order: Record<Severity, number> = { blocking: 0, warning: 1, suggestion: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  const score = Math.max(0, 100 - findings.reduce((n, f) => n + PENALTY[f.severity], 0));
  return { score, findings, sections, textChecked: Boolean(extraction) };
}
