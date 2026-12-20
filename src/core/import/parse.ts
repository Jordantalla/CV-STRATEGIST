/**
 * Analyse d'un CV importé (L11, D-026) : à partir des paragraphes extraits
 * (Word, texte ou PDF), propose une identité et des entrées de profil, chacune
 * marquée « sûre » ou « à vérifier » avec ses raisons. Rien n'est enregistré
 * ici : l'écran de revue fait valider chaque élément (§4.2).
 *
 * Heuristiques volontairement simples et explicables : dictionnaire de titres
 * de rubriques (FR/EN), expressions régulières pour les coordonnées et les
 * dates, découpage des entrées sur les dates et les puces. Ce qui n'est pas
 * reconnu n'est jamais perdu : il est rendu dans « non classé ».
 */
import type {
  CertificationInput,
  ContactKind,
  EducationInput,
  ExperienceInput,
  LanguageInput,
  ProjectInput,
  SkillInput,
} from "../../lib/ipc";
import type { ImportedParagraph } from "./assess";
import { before, findDates, fold, thisMonth, withoutDates, type FoundDates } from "./dates";

export type Rubric = "contact" | "summary" | "objective" | "experience" | "education" | "skills" | "languages" | "certifications" | "projects" | "ignored";

export interface Proposal<T> {
  key: string;
  data: T;
  /** Raisons de vérifier (vide : rien de douteux repéré). */
  checks: string[];
  /** Lignes d'origine, pour comparer. */
  source: string[];
}

export interface IdentityProposal {
  firstName: string | null;
  lastName: string | null;
  headline: string | null;
  careerSummary: string | null;
  careerObjective: string | null;
  contacts: Partial<Record<ContactKind, string>>;
  checks: string[];
}

export interface ImportProposal {
  identity: IdentityProposal;
  experiences: Proposal<ExperienceInput>[];
  education: Proposal<EducationInput>[];
  certifications: Proposal<CertificationInput>[];
  projects: Proposal<ProjectInput>[];
  skills: Proposal<SkillInput>[];
  languages: Proposal<LanguageInput>[];
  /** Rubriques reconnues, dans l'ordre du document (titre d'origine). */
  sections: { rubric: Rubric; title: string }[];
  /** Rubriques sans équivalent dans le profil (centres d'intérêt…), non importées. */
  ignored: { title: string; lines: string[] }[];
  /** Lignes non rattachées. */
  unclassified: string[];
}

// --- Rubriques -------------------------------------------------------------------

const HEADINGS: [Rubric, string[]][] = [
  ["contact", ["contact", "contacts", "coordonnees", "informations personnelles", "infos", "personal details", "contact details", "contact information"]],
  ["experience", ["experience", "experiences", "experience professionnelle", "experiences professionnelles", "parcours professionnel", "emplois", "stages", "stages et emplois", "work experience", "professional experience", "employment", "employment history", "career", "experience pro"]],
  ["education", ["formation", "formations", "etudes", "diplomes", "diplomes et formations", "formation academique", "cursus", "parcours academique", "education", "academic background", "studies"]],
  ["skills", ["competences", "competences techniques", "competences cles", "savoir-faire", "outils", "outils et technologies", "technologies", "skills", "technical skills", "key skills", "hard skills", "soft skills", "savoir-etre", "qualites"]],
  ["languages", ["langues", "langues etrangeres", "languages", "langue"]],
  ["certifications", ["certifications", "certification", "certificats", "certifications et formations", "certificates", "licenses & certifications", "licences et certifications"]],
  ["projects", ["projets", "projets personnels", "projets academiques", "projets realises", "realisations", "projects", "personal projects", "academic projects"]],
  ["summary", ["profil", "profil professionnel", "resume", "a propos", "a propos de moi", "presentation", "summary", "profile", "about", "about me", "professional summary"]],
  ["objective", ["objectif", "objectif professionnel", "projet professionnel", "objective", "career objective"]],
  ["ignored", ["centres d'interet", "centres d’interet", "loisirs", "interets", "activites extra-professionnelles", "vie associative", "references", "interests", "hobbies", "activities"]],
];
const HEADING_BY_LABEL = new Map(HEADINGS.flatMap(([rubric, labels]) => labels.map((l) => [l, rubric] as const)));

/** Rubrique d'une ligne de titre, ou null. */
export function headingOf(text: string, styled = false): Rubric | null {
  const label = fold(text)
    .replace(/[:：.•·|\-–—_*#]+$/g, "")
    .replace(/^[•·|\-–—_*#\s]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (label.length === 0 || label.length > 45) return null;
  const direct = HEADING_BY_LABEL.get(label);
  if (direct) return direct;
  // Titre stylé (Titre 2) ou en capitales : le premier mot suffit (« Compétences numériques »).
  if (styled || (text === text.toUpperCase() && /[A-Z]/.test(text))) {
    for (const [l, rubric] of HEADING_BY_LABEL) if (label.startsWith(`${l} `)) return rubric;
  }
  return null;
}

// --- Coordonnées ---------------------------------------------------------------------

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const PHONE = /\+\d{1,3}[\s.]?(?:\(0\)\s?)?\d(?:[\s.-]?\d{2}){4}(?!\d)|\+\d{1,3}(?:[\s.-]?\d{2,4}){3,5}(?!\d)|(?<!\d)0\d(?:[\s.-]?\d{2}){4}(?!\d)/;
const URL = /(?:https?:\/\/)?(?:www\.)?[\w-]+(?:\.[\w-]+)+(?:\/[^\s,;|·]*)?/gi;

function contactsIn(line: string, into: Partial<Record<ContactKind, string>>): string {
  let rest = line;
  const take = (re: RegExp) => {
    const m = re.exec(rest);
    if (!m) return null;
    rest = rest.replace(m[0], " ");
    return m[0].trim();
  };
  const email = take(EMAIL);
  if (email && !into.email) into.email = email;
  const phone = take(PHONE);
  if (phone && !into.phone) into.phone = phone.replace(/\s+/g, " ");
  for (const url of rest.match(URL) ?? []) {
    const lower = url.toLowerCase();
    if (!/[a-z]{2,}\.[a-z]{2,}/.test(lower) || /^\d/.test(lower)) continue;
    const kind: ContactKind = lower.includes("linkedin.com") ? "linkedin" : lower.includes("github.com") ? "github" : into.portfolio ? "website" : "portfolio";
    if (!into[kind]) into[kind] = url.replace(/[).]+$/, "");
    rest = rest.replace(url, " ");
  }
  return rest;
}

// --- Lignes ---------------------------------------------------------------------------

interface Line {
  text: string;
  bullet: boolean;
  heading: boolean;
}

const BULLET = /^\s*(?:[•●▪◦‣∙·*–—-]|\d{1,2}[.)])\s+/;

function toLines(paragraphs: ImportedParagraph[]): Line[] {
  const lines: Line[] = [];
  for (const p of paragraphs) {
    for (const raw of p.text.normalize("NFC").split("\n")) {
      const trimmed = raw.replace(/\t+/g, " ").replace(/\s+/g, " ").trim();
      if (!trimmed) continue;
      const bullet = p.listItem || BULLET.test(trimmed);
      lines.push({ text: bullet ? trimmed.replace(BULLET, "").trim() : trimmed, bullet, heading: p.heading !== null });
    }
  }
  return lines;
}

// --- Outils -----------------------------------------------------------------------------

/** Coupe au nombre de caractères permis, en le signalant. */
function cap(text: string, max: number, label: string, checks: string[]): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  checks.push(`${label} raccourci à ${max} caractères.`);
  return chars.slice(0, max).join("").trimEnd();
}

const SEPARATORS = /\s+[—–|]\s+|\s+-\s+|\s*,\s+|\s+chez\s+|\s+at\s+|\s+@\s+/i;

function splitPair(text: string): [string, string | null] {
  const m = SEPARATORS.exec(text);
  if (!m) return [text.trim(), null];
  return [text.slice(0, m.index).trim(), text.slice(m.index + m[0].length).trim() || null];
}

/** Lieu probable : une à trois mots sans chiffre (« Lyon », « Paris, France »). */
const isPlace = (t: string) => /^[\p{Lu}][\p{L}' -]+(?:,\s*[\p{Lu}][\p{L}' -]+)?$/u.test(t) && t.split(/\s+/).length <= 4;

interface Block {
  header: string[];
  bullets: string[];
  dates: FoundDates | null;
  source: string[];
}

/**
 * Découpe une rubrique en entrées. Deux mises en page courantes :
 * - en-tête puis période (« Poste — Organisation » puis « 2021 – 2024 ») : une
 *   nouvelle entrée commence après des puces, ou sur un nouvel en-tête quand
 *   l'entrée en cours a déjà sa période ;
 * - période d'abord, seule sur sa ligne : chaque période ouvre une entrée.
 * Une phrase (ponctuée ou longue) sous un en-tête est un élément détaillé.
 */
function blocks(lines: Line[]): Block[] {
  const firstHeader = lines.find((l) => !l.bullet);
  const firstDates = firstHeader ? findDates(firstHeader.text) : null;
  const datesFirst = firstHeader !== undefined && firstDates !== null && withoutDates(firstHeader.text, firstDates) === "";
  const out: Block[] = [];
  let cur: Block | null = null;
  const open = () => {
    cur = { header: [], bullets: [], dates: null, source: [] };
    out.push(cur);
    return cur;
  };
  for (const line of lines) {
    let block = cur as Block | null;
    if (line.bullet) {
      block ??= open();
      block.bullets.push(line.text);
      block.source.push(`• ${line.text}`);
      continue;
    }
    const dates = findDates(line.text);
    const isProse = line.text.length > 90 || /[.!]$/.test(line.text);
    if (block && block.header.length > 0 && isProse && !dates) {
      block.bullets.push(line.text);
      block.source.push(line.text);
      continue;
    }
    const startsEntry = datesFirst
      ? dates !== null && withoutDates(line.text, dates) === "" && (block?.header.length ?? 0) > 0
      : block !== null && (block.bullets.length > 0 || (dates !== null && block.dates !== null) || (dates === null && block.dates !== null && !isPlace(line.text)) || block.header.length >= 3);
    if (!block || startsEntry) block = open();
    if (dates && !block.dates) {
      block.dates = dates;
      const rest = withoutDates(line.text, dates);
      if (rest) block.header.push(rest);
    } else {
      block.header.push(line.text);
    }
    block.source.push(line.text);
  }
  return out;
}

function datesChecks(start: string | null, end: string | null, isCurrent: boolean, checks: string[]) {
  if (!start && !end && !isCurrent) checks.push("Aucune date trouvée.");
  if (start && end && before(end, start)) checks.push("La date de fin précède la date de début.");
  const now = thisMonth();
  if (start && before(now, start)) checks.push("La date de début est dans le futur.");
}

// --- Rubriques détaillées ---------------------------------------------------------------

const KIND_WORDS: [ExperienceInput["kind"] & string, RegExp][] = [
  ["internship", /\bstag(?:e|iaire)\b|\bintern(?:ship)?\b/i],
  ["apprenticeship", /\balternan(?:ce|ts?|tes?)\b|\bapprenti(?:e|ssage)?\b|\bapprentice/i],
  ["volunteer", /\bb[ée]n[ée]vol|\bvolunteer|\bassociati/i],
  ["freelance", /\bfreelance\b|\bind[ée]pendant|\bauto-?entrepreneur/i],
];

function experience(b: Block, key: string): Proposal<ExperienceInput> {
  const checks: string[] = [];
  const [first = "", ...others] = b.header;
  let [title, organization] = splitPair(first);
  let location: string | null = null;
  for (const line of others) {
    const [a, rest] = splitPair(line);
    if (!organization) {
      organization = a;
      if (rest && isPlace(rest)) location = rest;
    } else if (!location && isPlace(line)) location = line;
    else b.bullets.unshift(line);
  }
  if (organization && !location) {
    const [org, place] = splitPair(organization);
    if (place && isPlace(place)) [organization, location] = [org, place];
  }
  if (!title) {
    title = organization ?? "";
    organization = null;
  }
  if (!title) checks.push("Intitulé du poste introuvable.");
  if (!organization) checks.push("Organisation introuvable.");
  const all = `${b.header.join(" ")} ${b.bullets.join(" ")}`;
  const kind = KIND_WORDS.find(([, re]) => re.test(all))?.[0] ?? "job";
  const start = b.dates?.start ?? null;
  const isCurrent = b.dates?.isCurrent ?? false;
  const end = isCurrent ? null : (b.dates?.end ?? null);
  datesChecks(start, end, isCurrent, checks);
  const bullets = b.bullets.slice(0, 30);
  if (b.bullets.length > 30) checks.push("Plus de 30 éléments détaillés : seuls les 30 premiers sont repris.");
  return {
    key,
    checks,
    source: b.source,
    data: {
      kind,
      title: cap(title, 150, "Intitulé", checks),
      organization: organization ? cap(organization, 150, "Organisation", checks) : null,
      contractType: null,
      startDate: start ?? (end && !b.dates?.start ? end : null),
      endDate: end,
      isCurrent,
      location: location ? cap(location, 120, "Lieu", checks) : null,
      tools: null,
      items: bullets.map((text) => ({ kind: "mission" as const, text: cap(text, 500, "Élément détaillé", checks) })),
    },
  };
}

const DEGREE = /\b(master|licence|bachelor|bts|dut|but|dipl[ôo]me|doctorat|phd|baccalaur[ée]at|bac\b|mba|ing[ée]nieur|msc|bsc|mast[eè]re|cap\b|certificat|degree|deug|dea|dess|titre professionnel)/i;
const SCHOOL = /\b(universit[ée]|university|[ée]cole|school|institut|institute|iut|lyc[ée]e|college|coll[èe]ge|academy|acad[ée]mie|campus|faculty|facult[ée]|cnam|insa|ens\b|polytech)/i;

function education(b: Block, key: string): Proposal<EducationInput> {
  const checks: string[] = [];
  const parts = b.header.flatMap((l) => {
    const [a, c] = splitPair(l);
    return c ? [a, c] : [a];
  });
  let degree: string | null = parts.find((p) => DEGREE.test(p)) ?? null;
  let institution = parts.find((p) => p !== degree && SCHOOL.test(p)) ?? null;
  const rest = parts.filter((p) => p !== degree && p !== institution);
  let location: string | null = null;
  for (const p of rest) {
    if (!degree) degree = p;
    else if (!institution) institution = p;
    else if (!location && isPlace(p)) location = p;
    else b.bullets.push(p);
  }
  if (!institution) checks.push("Établissement introuvable : à compléter.");
  const start = b.dates?.start ?? null;
  const isCurrent = b.dates?.isCurrent ?? false;
  const end = isCurrent ? null : (b.dates?.end ?? null);
  datesChecks(start, end, isCurrent, checks);
  const enCours = /\ben cours\b|\bin progress\b/i.test(b.source.join(" "));
  const status: EducationInput["status"] = isCurrent || enCours || (end !== null && before(thisMonth(), end)) ? "in_progress" : "obtained";
  if (!end && !isCurrent && !enCours) checks.push("Statut déduit « obtenue » : à confirmer.");
  const description = b.bullets.join("\n") || null;
  return {
    key,
    checks,
    source: b.source,
    data: {
      institution: institution ? cap(institution, 150, "Établissement", checks) : "",
      degree: degree ? cap(degree, 200, "Diplôme", checks) : null,
      specialty: null,
      startDate: start,
      endDate: end,
      location: location ? cap(location, 120, "Lieu", checks) : null,
      description: description ? cap(description, 2000, "Description", checks) : null,
      status,
    },
  };
}

function project(b: Block, key: string): Proposal<ProjectInput> {
  const checks: string[] = [];
  const [first = "", ...others] = b.header;
  const [name, detail] = splitPair(first);
  let technologies: string | null = null;
  const description: string[] = [];
  for (const line of [...(detail ? [detail] : []), ...others, ...b.bullets]) {
    const tech = /^(?:technologies?|outils|stack|tech)\s*:\s*(.+)$/i.exec(line);
    if (tech?.[1] && !technologies) technologies = tech[1];
    else description.push(line);
  }
  const all = b.source.join(" ");
  const academic = /acad[ée]mique|universit|[ée]cole|scolaire|master|licence|cours|school|academic/i.test(all);
  const personal = /personnel|personal|perso\b/i.test(all);
  if (!academic && !personal) checks.push("Projet personnel ou académique : à préciser.");
  const status: ProjectInput["status"] = b.dates?.isCurrent || /en cours|in progress/i.test(all) ? "in_development" : b.dates?.end ? "completed" : null;
  const text = description.join("\n") || null;
  if (!name) checks.push("Nom du projet introuvable.");
  return {
    key,
    checks,
    source: b.source,
    data: {
      name: cap(name, 150, "Nom", checks),
      kind: academic && !personal ? "academic" : "personal",
      status,
      goal: null,
      context: null,
      description: text ? cap(text, 3000, "Description", checks) : null,
      technologies: technologies ? cap(technologies, 500, "Technologies", checks) : null,
      contributions: null,
      results: null,
      repoUrl: null,
      demoUrl: null,
    },
  };
}

function certifications(lines: Line[], next: () => string): Proposal<CertificationInput>[] {
  return lines.map((line) => {
    const checks: string[] = [];
    const found = findDates(line.text);
    const text = found ? withoutDates(line.text, found) : line.text;
    const [name, issuer] = splitPair(text.replace(/\(\s*(en cours|in progress|prévue?|planned)\s*\)/i, "").trim());
    const status: CertificationInput["status"] = /en cours|in progress|en pr[ée]paration/i.test(line.text)
      ? "in_progress"
      : /pr[ée]vue?|planned|[àa] venir/i.test(line.text)
        ? "planned"
        : "obtained";
    if (status === "obtained" && !found) checks.push("Statut déduit « obtenue » : à confirmer.");
    return {
      key: next(),
      checks,
      source: [line.text],
      data: {
        name: cap(name, 150, "Nom", checks),
        issuer: issuer ? cap(issuer, 150, "Organisme", checks) : null,
        date: found ? (found.end ?? found.start) : null,
        duration: null,
        credentialId: null,
        verificationUrl: null,
        status,
      },
    };
  });
}

const CATEGORY_WORDS: [SkillInput["category"] & string, RegExp][] = [
  ["behavioral", /soft|savoir-?[êe]tre|qualit|comportement|personnel|humain|relationnel/i],
  ["organizational", /gestion|organisation|management|projet|m[ée]thod/i],
  ["it", /informatique|logiciel|outil|bureautique|syst[èe]me|r[ée]seau|programm|langage|d[ée]veloppement|cloud|donn[ée]es|database|software|tools|it\b|web|s[ée]curit|devops/i],
  ["business", /m[ée]tier|fonctionnel|domaine|gouvernance|conformit|juridique|finance|business|marketing|commercial/i],
];

function skills(lines: Line[], context: string, next: () => string): Proposal<SkillInput>[] {
  const out: Proposal<SkillInput>[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const labelled = /^([^:]{2,40}):\s*(.+)$/.exec(line.text);
    const label = labelled?.[1] ?? null;
    const items = (labelled?.[2] ?? line.text).split(/\s*[,;·•|]\s*|\s+\/\s+/).map((s) => s.replace(/[.\s]+$/, "").trim());
    const category = (label && CATEGORY_WORDS.find(([, re]) => re.test(label))?.[0]) || null;
    for (const name of items) {
      if (!name || name.length > 100 || seen.has(fold(name))) continue;
      seen.add(fold(name));
      const checks: string[] = [];
      if (!category) checks.push("Catégorie à confirmer.");
      // Une compétence citée dans une expérience est sans doute pratiquée en entreprise.
      const used = context.includes(fold(name));
      out.push({
        key: next(),
        checks,
        source: [line.text],
        data: {
          name,
          category: category ?? "technical",
          declaredLevel: null,
          masteryStatus: used ? "professional" : "theoretical",
          usageContext: null,
          evidence: [],
        },
      });
    }
  }
  return out;
}

const CEFR = /\b([ABC][12])\b/;
const KNOWN_LANGUAGES = new Set(
  "francais anglais espagnol allemand italien portugais arabe chinois mandarin cantonais japonais russe neerlandais polonais turc coreen hindi roumain grec suedois norvegien danois finnois hebreu vietnamien wolof lingala swahili bambara berbere kabyle tamoul ourdou persan farsi ukrainien tcheque hongrois bulgare serbe croate catalan basque breton corse creole malgache english french spanish german italian portuguese arabic chinese japanese russian dutch polish turkish korean romanian greek swedish norwegian danish finnish hebrew vietnamese ukrainian czech hungarian catalan".split(" "),
);
const LEVEL_WORDS: [LanguageInput["overallLevel"] & string, RegExp][] = [
  ["native", /maternelle|natif|native|bilingue|mother tongue|langue m[èe]re/i],
  ["C1", /courant|fluent|avanc[ée]|advanced|professionnel/i],
  ["B1", /interm[ée]diaire|intermediate|op[ée]rationnel/i],
  ["A2", /notions|d[ée]butant|scolaire|basic|beginner|[ée]l[ée]mentaire/i],
];

function languages(lines: Line[], next: () => string, rejected: string[]): Proposal<LanguageInput>[] {
  const parts = lines.flatMap((l) => l.text.split(/\s*[,;·•|]\s*(?![^()]*\))/).map((p) => ({ p, line: l.text })));
  return parts
    .filter(({ p }) => p.trim().length > 0)
    .flatMap(({ p, line }) => {
      const checks: string[] = [];
      const name = (p.split(/\s*[:(–—-]\s*|\s+/)[0] ?? p).trim();
      const rest = p.slice(name.length);
      const code = CEFR.exec(rest)?.[1] as LanguageInput["overallLevel"] | undefined;
      const word = LEVEL_WORDS.find(([, re]) => re.test(rest))?.[0];
      const level = code ?? word ?? null;
      const known = KNOWN_LANGUAGES.has(fold(name));
      // Ni langue connue ni niveau : sans doute une autre information (nom, titre d'une colonne voisine).
      if (!known && !level) {
        rejected.push(p.trim());
        return [];
      }
      if (!known) checks.push("Langue non reconnue : à vérifier.");
      if (!code && word && word !== "native") checks.push("Niveau déduit du texte : à confirmer.");
      if (!level) checks.push("Niveau introuvable.");
      return [{
        key: next(),
        checks,
        source: [line],
        data: {
          name: cap(name.charAt(0).toUpperCase() + name.slice(1), 60, "Langue", checks),
          overallLevel: level,
          listening: null,
          speaking: null,
          reading: null,
          writing: null,
          certification: /toeic|toefl|ielts|delf|dalf|cambridge|goethe|dele/i.exec(rest) ? rest.replace(/^[\s:(–—-]+|[)\s]+$/g, "") : null,
        },
      }];
    });
}

// --- Identité ---------------------------------------------------------------------------

const NAME_WORD = /^[\p{Lu}][\p{L}'’-]*$/u;

const isName = (t: string) => {
  const words = t.split(/\s+/);
  return words.length >= 2 && words.length <= 4 && words.every((w) => NAME_WORD.test(w) || /^[\p{Lu}'’-]{2,}$/u.test(w)) && !headingOf(t);
};

const capitalized = (w: string) => w.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase());

function splitName(text: string, checks: string[]): { firstName: string; lastName: string | null } {
  const words = text.split(/\s+/);
  // NOM en capitales : c'est le nom de famille, où qu'il soit.
  const upper = words.filter((w) => w.length > 1 && w === w.toUpperCase());
  if (upper.length > 0 && upper.length < words.length) {
    return { firstName: words.filter((w) => !upper.includes(w)).join(" "), lastName: upper.map(capitalized).join(" ") };
  }
  if (words.length > 2) checks.push("Prénom et nom : découpage à vérifier.");
  return { firstName: words[0] ?? text, lastName: words.slice(1).join(" ") || null };
}

const PARTS = /\s*[|·•—–]\s*|\s+-\s+/;

/**
 * Identité : nom, titre, coordonnées. Les lignes de l'en-tête qui portent une
 * coordonnée (et celles d'une rubrique « Contact ») sont découpées : un lieu
 * isolé parmi elles est la ville. Les autres lignes donnent le nom, le titre
 * et un éventuel résumé.
 */
function identity(header: Line[], contactLines: Line[], all: Line[]): { identity: IdentityProposal; leftover: string[] } {
  const contacts: Partial<Record<ContactKind, string>> = {};
  const checks: string[] = [];
  const texts: string[] = [];
  const setPlace = (part: string) => {
    if (contacts.city || !isPlace(part) || part.split(/[\s,]+/).length > 4) return false;
    const [city, country] = part.split(/\s*,\s*/);
    if (city) contacts.city = city;
    if (country) contacts.country = country;
    return true;
  };
  for (const line of [...header, ...contactLines]) {
    const before = Object.keys(contacts).length;
    const rest = contactsIn(line.text, contacts);
    const isContactLine = contactLines.includes(line) || Object.keys(contacts).length > before;
    const parts = rest.split(PARTS).map((p) => p.replace(/^[\s,;]+|[\s,;]+$/g, "")).filter((p) => /[\p{L}]/u.test(p));
    if (isContactLine) {
      for (const part of parts) if (!setPlace(part)) texts.push(part);
    } else if (parts.length > 0) {
      texts.push(parts.join(" — "));
    }
  }
  // Coordonnées hors de l'en-tête (colonne latérale) : cherchées dans tout le document.
  if (!contacts.email || !contacts.phone) for (const line of all) contactsIn(line.text, contacts);

  let firstName: string | null = null;
  let lastName: string | null = null;
  const nameIndex = texts.findIndex(isName);
  if (nameIndex >= 0) {
    ({ firstName, lastName } = splitName(texts[nameIndex] as string, checks));
    texts.splice(nameIndex, 1);
  }
  // Ville seule sur une ligne « Ville, Pays ».
  if (!contacts.city) {
    const i = texts.findIndex((t) => t.includes(",") && setPlace(t));
    if (i >= 0) texts.splice(i, 1);
  }
  const headlineIndex = texts.findIndex((t) => t.length <= 120 && !/[.!]$/.test(t));
  const headline = headlineIndex >= 0 ? (texts[headlineIndex] as string) : null;
  const leftover = texts.filter((_, i) => i !== headlineIndex);
  const summary = leftover.filter((t) => t.length > 80);
  return {
    identity: {
      firstName: firstName ? firstName.slice(0, 80) : null,
      lastName: lastName ? lastName.slice(0, 80) : null,
      headline,
      careerSummary: summary.join("\n") || null,
      careerObjective: null,
      contacts,
      checks,
    },
    leftover: leftover.filter((t) => t.length <= 80),
  };
}

/** Nom introuvable dans l'en-tête (colonne latérale lue d'abord) : cherché parmi les lignes non classées. */
function nameFromLeftovers(p: ImportProposal) {
  const id = p.identity;
  if (id.firstName) return;
  const i = p.unclassified.findIndex(isName);
  if (i < 0) {
    id.checks.push("Nom introuvable : à compléter.");
    return;
  }
  ({ firstName: id.firstName, lastName: id.lastName } = splitName(p.unclassified[i] as string, id.checks));
  id.checks.push("Nom trouvé hors de l'en-tête : à vérifier.");
  const nextLine = p.unclassified[i + 1];
  const taken = nextLine !== undefined && !id.headline && nextLine.length <= 120;
  if (taken) id.headline = nextLine;
  p.unclassified.splice(i, taken ? 2 : 1);
}

// --- Analyse --------------------------------------------------------------------------------

export function parseCv(paragraphs: ImportedParagraph[]): ImportProposal {
  const lines = toLines(paragraphs);
  const sections: { rubric: Rubric; title: string; lines: Line[] }[] = [];
  const header: Line[] = [];
  for (const line of lines) {
    const rubric = !line.bullet ? headingOf(line.text, line.heading) : null;
    if (rubric) sections.push({ rubric, title: line.text.replace(/[:：]\s*$/, ""), lines: [] });
    else if (sections.length === 0) header.push(line);
    else (sections[sections.length - 1] as { lines: Line[] }).lines.push(line);
  }

  // Rubrique « Contact » (souvent une colonne latérale) : traitée avec l'en-tête.
  const contactLines = sections.filter((s) => s.rubric === "contact").flatMap((s) => s.lines);
  const { identity: id, leftover } = identity(header, contactLines, lines);
  let n = 0;
  const next = () => `import-${++n}`;
  const proposal: ImportProposal = {
    identity: id,
    experiences: [],
    education: [],
    certifications: [],
    projects: [],
    skills: [],
    languages: [],
    sections: sections.map(({ rubric, title }) => ({ rubric, title })),
    ignored: [],
    unclassified: leftover,
  };
  const experienceText = fold(sections.filter((s) => s.rubric === "experience").flatMap((s) => s.lines.map((l) => l.text)).join(" "));
  for (const s of sections) {
    const prose = s.lines.map((l) => l.text).join("\n");
    switch (s.rubric) {
      case "summary":
        id.careerSummary = [id.careerSummary, prose].filter(Boolean).join("\n").slice(0, 2000) || null;
        break;
      case "objective":
        id.careerObjective = prose.slice(0, 1000) || null;
        break;
      case "experience":
        proposal.experiences.push(...blocks(s.lines).map((b) => experience(b, next())));
        break;
      case "education":
        proposal.education.push(...blocks(s.lines).map((b) => education(b, next())));
        break;
      case "projects":
        proposal.projects.push(...blocks(s.lines).map((b) => project(b, next())));
        break;
      case "certifications":
        proposal.certifications.push(...certifications(s.lines, next));
        break;
      case "skills":
        proposal.skills.push(...skills(s.lines, experienceText, next));
        break;
      case "languages":
        proposal.languages.push(...languages(s.lines, next, proposal.unclassified));
        break;
      case "contact":
        break;
      case "ignored":
        proposal.ignored.push({ title: s.title, lines: s.lines.map((l) => l.text) });
        break;
    }
  }
  overlaps(proposal.experiences);
  nameFromLeftovers(proposal);
  return proposal;
}

/** Signale les périodes d'emploi qui se chevauchent (fréquent et légitime, mais à vérifier). */
function overlaps(list: Proposal<ExperienceInput>[]) {
  const now = thisMonth();
  const span = (e: ExperienceInput) => (e.startDate ? { s: e.startDate, e: e.isCurrent ? now : (e.endDate ?? e.startDate) } : null);
  list.forEach((a, i) => {
    const sa = span(a.data);
    if (!sa) return;
    list.slice(i + 1).forEach((b) => {
      const sb = span(b.data);
      if (!sb || a.data.kind !== "job" || b.data.kind !== "job") return;
      if (before(sa.s, sb.e) && before(sb.s, sa.e)) {
        a.checks.push(`Période qui chevauche « ${b.data.title} ».`);
        b.checks.push(`Période qui chevauche « ${a.data.title} ».`);
      }
    });
  });
}
