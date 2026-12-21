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
import { formatDate } from "../profile/dates";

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

/** « mars 2023 – aujourd'hui », « 2021 – 2023 », « 2022 », ou rien. */
export function experiencePeriod(e: Pick<Experience, "startDate" | "endDate" | "isCurrent">): string {
  const start = e.startDate ? formatDate(e.startDate) : null;
  const end = e.isCurrent ? "aujourd'hui" : e.endDate ? formatDate(e.endDate) : null;
  if (start && end) return `${start} – ${end}`;
  if (e.isCurrent) return "En cours";
  return start ?? end ?? "";
}

/** Une formation en cours ou interrompue le dit toujours : elle n'est jamais présentée comme obtenue. */
export function educationPeriod(e: Pick<Education, "startDate" | "endDate" | "status">): string {
  const start = e.startDate ? formatDate(e.startDate) : null;
  const end = e.endDate ? formatDate(e.endDate) : null;
  switch (e.status) {
    case "in_progress":
      return start ? `${start} – en cours` : "En cours";
    case "interrupted":
    {
      const range = start && end ? `${start} – ${end}` : (start ?? end);
      return range ? `${range} (interrompue)` : "Interrompue";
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

const LANGUAGE_LEVEL = (level: string | null) => (level === "native" ? "langue maternelle" : level);

const CERTIFICATION_STATUS = { obtained: null, in_progress: "En cours", planned: "Prévue" } as const;
const PROJECT_STATUS = { in_development: "En cours de développement", completed: null, abandoned: "Interrompu" } as const;
const PROJECT_KIND = { personal: "Projet personnel", academic: "Projet académique" } as const;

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
          detail: join([PROJECT_KIND[p.kind], p.status ? PROJECT_STATUS[p.status] : null], " · "),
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
        detail: join([c.issuer, CERTIFICATION_STATUS[c.status]], " · ") || null,
        items: none,
      }));
    case "skills":
      return d.skills.map((s) => ({ type: "skill" as const, id: s.id, label: s.name, detail: null, items: none }));
    case "languages":
      return d.languages.map((l) => ({
        type: "language" as const,
        id: l.id,
        label: l.name,
        detail: LANGUAGE_LEVEL(l.overallLevel),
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

function experienceEntry(e: Experience, { hiddenItems: hidden, itemTexts }: DraftEntry): RenderEntry {
  const own = new Map(itemTexts.map((t) => [t.itemId, t.text.trim()]));
  return {
    title: e.title,
    org: e.organization,
    place: e.location,
    period: experiencePeriod(e),
    bullets: [...e.items.filter((i) => !hidden.includes(i.id)).map((i) => own.get(i.id) || i.text), ...(e.tools ? [`Outils : ${e.tools}`] : [])],
  };
}

function projectEntry(p: Project): RenderEntry {
  return {
    title: p.name,
    org: PROJECT_KIND[p.kind],
    place: null,
    period: p.status ? (PROJECT_STATUS[p.status] ?? "") : "",
    bullets: [p.description ?? p.goal, p.contributions, p.results, p.technologies ? `Technologies : ${p.technologies}` : null].filter(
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

  const entry = (e: DraftEntry): RenderEntry | null => {
    switch (e.sourceType) {
      case "experience": {
        const x = exp.get(e.sourceId);
        return x ? experienceEntry(x, e) : null;
      }
      case "project": {
        const x = proj.get(e.sourceId);
        return x ? projectEntry(x) : null;
      }
      case "education": {
        const x = edu.get(e.sourceId);
        if (!x) return null;
        const title = educationTitle(x);
        return {
          title,
          org: title === x.institution ? null : x.institution,
          place: x.location,
          period: educationPeriod(x),
          bullets: x.description ? [x.description] : [],
        };
      }
      case "certification": {
        const x = cert.get(e.sourceId);
        if (!x) return null;
        const status = CERTIFICATION_STATUS[x.status];
        const date = x.date ? formatDate(x.date) : null;
        return { title: x.name, org: x.issuer, place: null, period: status ? join([status, date], " — ") : (date ?? ""), bullets: [] };
      }
      default:
        return null;
    }
  };

  const listItem = (e: DraftEntry): string | null => {
    if (e.sourceType === "skill") return skill.get(e.sourceId)?.name ?? null;
    if (e.sourceType === "language") {
      const l = lang.get(e.sourceId);
      if (!l) return null;
      const level = LANGUAGE_LEVEL(l.overallLevel);
      return level ? `${l.name} — ${level}` : l.name;
    }
    return null;
  };

  const sections: CvSection[] = [];
  for (const s of draft.sections) {
    if (!s.included) continue;
    const title = s.title.trim() || SECTION_LABEL[s.kind];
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
    lang: "fr",
    person: { name: fullName(d.profile), headline: draft.texts.headline?.text.trim() || d.profile.headline, contacts: contactLines(draft.contacts, d.profile.contacts) },
    template: draft.template,
    layout: { ...draft.layout },
    sections,
  };
}
