/**
 * Contenu d'un CV (lot L6) : à partir de la sélection enregistrée et du profil
 * maître, produit les données de rendu. Rien n'est inventé ni embelli : une
 * formation ou une certification en cours est présentée comme telle, une
 * information absente reste absente. Module pur, sans accès au processus natif.
 */
import type {
  ContactKind,
  CvRenderData,
  CvSaveInput,
  CvSection,
  CvSectionKind,
  CvSourceType,
  CvEntry as RenderEntry,
  Education,
  Experience,
  Project,
} from "../../lib/ipc";
import { CONTACT_KINDS } from "../../lib/ipc";
import type { ProfileData } from "../profile/gaps";
import { CV_WORDS, dateIn, SECTION_TITLES, type CvWords } from "./language";

/** Brouillon d'un CV : exactement ce qui est enregistré. */
export type CvDraft = CvSaveInput;
export type DraftSection = CvDraft["sections"][number];
export type DraftEntry = DraftSection["entries"][number];

/** Nom de chaque rubrique dans l'interface (le titre sur le CV est modifiable). */
export const SECTION_LABEL: Record<CvSectionKind, string> = {
  summary: "Présentation",
  experience: "Expériences",
  education: "Formations",
  projects: "Projets",
  certifications: "Certifications",
  skills: "Compétences",
  languages: "Langues",
};

/** Page du profil où se modifie le contenu de chaque rubrique. */
export const SECTION_ROUTE = {
  summary: "profil",
  experience: "profil/experiences",
  education: "profil/formations",
  projects: "profil/projets",
  certifications: "profil/certifications",
  skills: "profil/competences",
  languages: "profil/langues",
} as const satisfies Record<CvSectionKind, string>;

export const CONTACT_LABEL: Record<ContactKind, string> = {
  email: "Adresse e-mail",
  phone: "Téléphone",
  city: "Ville",
  country: "Pays",
  linkedin: "LinkedIn",
  github: "GitHub",
  portfolio: "Portfolio",
  website: "Site personnel",
};

const LINE_MAX = 300;

/** Les types « projet » d'expérience sont proposés dans la rubrique Projets (D-021). */
export const isProjectExperience = (e: Experience) => e.kind === "academic_project" || e.kind === "personal_project";

/** Source du profil proposée dans une rubrique, avec ce qu'il faut pour la reconnaître. */
export interface Source {
  type: CvSourceType;
  id: string;
  label: string;
  detail: string | null;
  /** Éléments détaillés (expériences seulement). */
  items: { id: string; text: string }[];
}

export const sourceKey = (type: CvSourceType, id: string) => `${type}:${id}`;

const join = (parts: (string | null | undefined)[], sep: string) => parts.filter((p): p is string => Boolean(p)).join(sep);

/** « mars 2023 – aujourd'hui », « 2021 – 2023 », « 2022 », ou rien ; en anglais : « March 2023 – Present ». */
export function experiencePeriod(e: Pick<Experience, "startDate" | "endDate" | "isCurrent">, w: CvWords = CV_WORDS.fr): string {
  const start = e.startDate ? dateIn(e.startDate, w) : null;
  const end = e.isCurrent ? w.now : e.endDate ? dateIn(e.endDate, w) : null;
  if (start && end) return `${start} – ${end}`;
  if (e.isCurrent) return w.inProgress;
  return start ?? end ?? "";
}

/** Une formation en cours ou interrompue le dit toujours : elle n'est jamais présentée comme obtenue. */
export function educationPeriod(e: Pick<Education, "startDate" | "endDate" | "status">, w: CvWords = CV_WORDS.fr): string {
  const start = e.startDate ? dateIn(e.startDate, w) : null;
  const end = e.endDate ? dateIn(e.endDate, w) : null;
  switch (e.status) {
    case "in_progress":
      return start ? `${start} – ${w.ongoing}` : w.inProgress;
    case "interrupted":
    {
      const range = start && end ? `${start} – ${end}` : (start ?? end);
      return range ? `${range} ${w.interruptedAfter}` : w.interrupted;
    }
    case "obtained":
      return start && end ? `${start} – ${end}` : (end ?? start ?? "");
  }
}

export function educationTitle(e: Pick<Education, "degree" | "specialty" | "institution">): string {
  if (!e.degree) return e.specialty ?? e.institution;
  const full = e.specialty ? `${e.degree} — ${e.specialty}` : e.degree;
  return full.length <= LINE_MAX ? full : e.degree;
}

const languageLevel = (level: string | null, w: CvWords) => (level === "native" ? w.native : level);
const certificationStatus = (status: "obtained" | "in_progress" | "planned", w: CvWords) => ({ obtained: null, in_progress: w.inProgress, planned: w.planned })[status];
const projectStatus = (status: "in_development" | "completed" | "abandoned", w: CvWords) => ({ in_development: w.inDevelopment, completed: null, abandoned: w.abandoned })[status];
const projectKind = (kind: "personal" | "academic", w: CvWords) => (kind === "personal" ? w.personalProject : w.academicProject);

function experienceSource(e: Experience): Source {
  return {
    type: "experience",
    id: e.id,
    label: e.organization ? `${e.title} — ${e.organization}` : e.title,
    detail: experiencePeriod(e) || null,
    items: e.items.map((i) => ({ id: i.id, text: i.text })),
  };
}

/** Sources du profil admises dans une rubrique, dans l'ordre du profil. */
export function sourcesFor(kind: CvSectionKind, d: ProfileData): Source[] {
  const none: Source["items"] = [];
  switch (kind) {
    case "summary":
      return [];
    case "experience":
      return d.experiences.filter((e) => !isProjectExperience(e)).map(experienceSource);
    case "projects":
      return [
        ...d.projects.map((p) => ({
          type: "project" as const,
          id: p.id,
          label: p.name,
          detail: join([projectKind(p.kind, CV_WORDS.fr), p.status ? projectStatus(p.status, CV_WORDS.fr) : null], " · "),
          items: none,
        })),
        ...d.experiences.filter(isProjectExperience).map(experienceSource),
      ];
    case "education":
      return d.education.map((e) => ({
        type: "education" as const,
        id: e.id,
        label: educationTitle(e),
        detail: join([e.degree || e.specialty ? e.institution : null, educationPeriod(e)], " · ") || null,
        items: none,
      }));
    case "certifications":
      return d.certifications.map((c) => ({
        type: "certification" as const,
        id: c.id,
        label: c.name,
        detail: join([c.issuer, certificationStatus(c.status, CV_WORDS.fr)], " · ") || null,
        items: none,
      }));
    case "skills":
      return d.skills.map((s) => ({ type: "skill" as const, id: s.id, label: s.name, detail: null, items: none }));
    case "languages":
      return d.languages.map((l) => ({
        type: "language" as const,
        id: l.id,
        label: l.name,
        detail: languageLevel(l.overallLevel, CV_WORDS.fr),
        items: none,
      }));
  }
}

/** Toutes les sources du profil, par clé (une expérience n'apparaît qu'une fois). */
export function sourceIndex(d: ProfileData): Map<string, Source> {
  const index = new Map<string, Source>();
  for (const kind of ["experience", "projects", "education", "certifications", "skills", "languages"] as const) {
    for (const s of sourcesFor(kind, d)) index.set(sourceKey(s.type, s.id), s);
  }
  return index;
}

/** Retire de l'affichage le protocole et la barre finale : « linkedin.com/in/nom ». */
const bareUrl = (url: string) => url.replace(/^https?:\/\//i, "").replace(/\/$/, "");

const URL_CONTACTS = new Set<ContactKind>(["linkedin", "github", "portfolio", "website"]);

/** Coordonnées affichées, dans l'ordre de la page Identité ; ville et pays réunis. */
export function contactLines(shown: readonly ContactKind[], values: Record<ContactKind, string | null>): string[] {
  const on = (k: ContactKind) => (shown.includes(k) ? values[k] : null);
  const lines: string[] = [];
  for (const kind of CONTACT_KINDS) {
    if (kind === "country") continue;
    if (kind === "city") {
      const place = join([on("city"), on("country")], ", ");
      if (place) lines.push(place);
      continue;
    }
    const value = on(kind);
    if (value) lines.push(URL_CONTACTS.has(kind) ? bareUrl(value) : value);
  }
  return lines;
}

export const fullName = (p: ProfileData["profile"]) => join([p.firstName, p.lastName], " ");

/** « Outils : … » en français, « Tools: … » en anglais. */
const labelled = (label: string, value: string, w: CvWords) => (w === CV_WORDS.fr ? `${label} : ${value}` : `${label}: ${value}`);

/** Intitulé de l'entrée dans le profil (poste, diplôme, projet, certification, compétence, langue). */
export function profileTitleOf(entry: Pick<DraftEntry, "sourceType" | "sourceId">, d: ProfileData): string | null {
  const find = <T extends { id: string }>(list: T[]) => list.find((x) => x.id === entry.sourceId);
  switch (entry.sourceType) {
    case "experience":
      return find(d.experiences)?.title ?? null;
    case "education": {
      const x = find(d.education);
      return x ? educationTitle(x) : null;
    }
    case "project":
      return find(d.projects)?.name ?? null;
    case "certification":
      return find(d.certifications)?.name ?? null;
    case "skill":
      return find(d.skills)?.name ?? null;
    case "language":
      return find(d.languages)?.name ?? null;
  }
}

/** Intitulé propre au CV (L29), sinon celui du profil. */
export const ownTitle = (entry: Pick<DraftEntry, "titleText">, profileTitle: string) => entry.titleText?.text.trim() || profileTitle;

function experienceEntry(e: Experience, entry: DraftEntry, w: CvWords): RenderEntry {
  const own = new Map(entry.itemTexts.map((t) => [t.itemId, t.text.trim()]));
  return {
    title: ownTitle(entry, e.title),
    org: e.organization,
    place: e.location,
    period: experiencePeriod(e, w),
    bullets: [...e.items.filter((i) => !entry.hiddenItems.includes(i.id)).map((i) => own.get(i.id) || i.text), ...(e.tools ? [labelled(w.tools, e.tools, w)] : [])],
  };
}

function projectEntry(p: Project, entry: DraftEntry, w: CvWords): RenderEntry {
  return {
    title: ownTitle(entry, p.name),
    org: projectKind(p.kind, w),
    place: null,
    period: p.status ? (projectStatus(p.status, w) ?? "") : "",
    bullets: [p.description ?? p.goal, p.contributions, p.results, p.technologies ? labelled(w.technologies, p.technologies, w) : null].filter(
      (b): b is string => Boolean(b),
    ),
  };
}

/** Données de rendu du CV. Les entrées dont la source n'existe plus sont ignorées. */
export function resolveCv(draft: CvDraft, d: ProfileData): CvRenderData {
  const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const exp = byId(d.experiences);
  const edu = byId(d.education);
  const proj = byId(d.projects);
  const cert = byId(d.certifications);
  const skill = byId(d.skills);
  const lang = byId(d.languages);
  const w = CV_WORDS[draft.language];

  const entry = (e: DraftEntry): RenderEntry | null => {
    switch (e.sourceType) {
      case "experience": {
        const x = exp.get(e.sourceId);
        return x ? experienceEntry(x, e, w) : null;
      }
      case "project": {
        const x = proj.get(e.sourceId);
        return x ? projectEntry(x, e, w) : null;
      }
      case "education": {
        const x = edu.get(e.sourceId);
        if (!x) return null;
        const title = educationTitle(x);
        return {
          title: ownTitle(e, title),
          org: title === x.institution ? null : x.institution,
          place: x.location,
          period: educationPeriod(x, w),
          bullets: x.description ? [x.description] : [],
        };
      }
      case "certification": {
        const x = cert.get(e.sourceId);
        if (!x) return null;
        const status = certificationStatus(x.status, w);
        const date = x.date ? dateIn(x.date, w) : null;
        return { title: ownTitle(e, x.name), org: x.issuer, place: null, period: status ? join([status, date], " — ") : (date ?? ""), bullets: [] };
      }
      default:
        return null;
    }
  };

  const listItem = (e: DraftEntry): string | null => {
    if (e.sourceType === "skill") {
      const name = skill.get(e.sourceId)?.name;
      return name ? ownTitle(e, name) : null;
    }
    if (e.sourceType === "language") {
      const l = lang.get(e.sourceId);
      if (!l) return null;
      const level = languageLevel(l.overallLevel, w);
      const name = ownTitle(e, l.name);
      return level ? `${name} — ${level}` : name;
    }
    return null;
  };

  const sections: CvSection[] = [];
  for (const s of draft.sections) {
    if (!s.included) continue;
    const title = s.title.trim() || (new Map(SECTION_TITLES[draft.language]).get(s.kind) ?? SECTION_LABEL[s.kind]);
    const brk = s.pageBreakBefore ? { breakBefore: true } : {};
    if (s.kind === "summary") {
      const text = draft.texts.summary?.text.trim() || d.profile.careerSummary;
      if (text) sections.push({ kind: "text", title, text, ...brk });
    } else if (s.kind === "skills" || s.kind === "languages") {
      const items = s.entries.map(listItem).filter((x): x is string => x !== null);
      if (items.length > 0) sections.push({ kind: "list", title, items, ...brk });
    } else {
      const entries = s.entries.map(entry).filter((x): x is RenderEntry => x !== null);
      if (entries.length > 0) sections.push({ kind: "entries", title, entries, ...brk });
    }
  }

  return {
    lang: draft.language,
    person: { name: fullName(d.profile), headline: draft.texts.headline?.text.trim() || d.profile.headline, contacts: contactLines(draft.contacts, d.profile.contacts) },
    template: draft.template,
    layout: { ...draft.layout },
    sections,
  };
}
