/**
 * Analyse d'une offre d'emploi par règles (L16, §4.4), sans IA ni réseau.
 *
 * Le texte est une donnée : il est découpé et comparé à des listes, jamais
 * interprété. Chaque exigence garde la phrase d'où elle vient. Son importance
 * n'est affirmée que si l'offre l'écrit (« obligatoire », « souhaité »…) ;
 * sinon elle est « à confirmer ». Rien n'est enregistré ici.
 */
import type { CONTRACT_TYPES, EXPERIENCE_LEVELS, Importance, RequirementCategory } from "../../lib/ipc";
import { VOCABULARY, type TermCategory } from "./vocabulary";

type Contract = (typeof CONTRACT_TYPES)[number];
type Level = (typeof EXPERIENCE_LEVELS)[number];

export const QUOTE_MAX = 600;
export const LABEL_MAX = 300;
export const REQUIREMENTS_MAX = 200;
const MISSIONS_MAX = 40;

export interface FoundRequirement {
  category: RequirementCategory;
  label: string;
  /** Absente pour une mission seulement. */
  importance: Importance | null;
  quote: string;
  /** Mots de l'offre qui justifient l'importance ; absents si elle est à confirmer. */
  cue: string | null;
}

export interface Found<T> {
  value: T;
  quote: string;
}

export interface OfferAnalysis {
  company: Found<string> | null;
  location: Found<string> | null;
  contractType: Found<Contract> | null;
  experienceLevel: Found<Level> | null;
  requirements: FoundRequirement[];
  /** Phrases décrivant le profil où aucun terme n'a été reconnu. */
  unmatched: string[];
}

export interface KnownTerm {
  category: RequirementCategory;
  label: string;
}

// --- Texte ---------------------------------------------------------------------

/** Minuscules sans accents, à longueur constante : les positions restent celles du texte. */
export function foldSame(s: string): string {
  let out = "";
  for (const unit of s.split("")) {
    if (unit === "’" || unit === "‘") out += "'";
    else if (unit === " " || unit === " " || unit === "\t") out += " ";
    else {
      const folded = unit.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      out += folded.length === 1 ? folded : unit;
    }
  }
  return out;
}

const BULLET = /^\s*(?:[•◦▪●‣∙·*–—-]|\d{1,2}[.)])\s+/;
const clip = (s: string, max: number) => {
  const chars = [...s];
  return chars.length <= max ? s : `${chars.slice(0, max - 1).join("")}…`;
};

function sentences(line: string): string[] {
  return line
    .split(/(?<=[.!?;])\s+(?=[\p{Lu}\d«"]|l'|la |le |les )/u)
    .map((s) => s.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s))
    .flatMap(pieces);
}

/** Texte sans ponctuation : coupé en morceaux, pour que la citation reste exacte et l'analyse rapide. */
function pieces(s: string): string[] {
  if (s.length <= QUOTE_MAX) return [s];
  const out: string[] = [];
  for (let rest = s; rest !== ""; ) {
    const space = rest.length > QUOTE_MAX ? rest.lastIndexOf(" ", QUOTE_MAX) : -1;
    const cut = space > 0 ? space : QUOTE_MAX;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  return out;
}

// --- Rubriques --------------------------------------------------------------------

type Zone = "intro" | "missions" | "profile" | "required" | "desired" | "complementary" | "ignored";

/** Titres reconnus, du plus précis au plus général. */
const HEADINGS: readonly [Zone, RegExp][] = [
  ["ignored", /\b(a propos|qui sommes[- ]nous|notre entreprise|l'entreprise|presentation de (?:la societe|l'entreprise)|about (?:us|the company)|who we are)\b/],
  ["ignored", /\b(nous (?:vous )?(?:offrons|proposons)|ce que nous (?:offrons|proposons)|avantages|remuneration|salaire|conditions|pourquoi nous|benefits|what we offer|perks)\b/],
  ["ignored", /\b(processus de recrutement|deroulement|pour postuler|comment postuler|candidature|recruitment process|how to apply)\b/],
  ["complementary", /^(?:les |vos |un |des )?(?:petits? )?(?:plus|atouts?|bonus)$|\b(nice to have|serait un plus|seraient un plus)\b/],
  ["desired", /\b(souhaite(?:e|es|s)?|apprecie(?:e|es|s)?|preferred|idealement)$/],
  ["required", /\b(requis(?:e|es)?|exige(?:e|es|s)?|obligatoires?|indispensables?|required)$/],
  ["missions", /\b(missions?|responsabilites|activites|taches|description du poste|le poste|votre role|ce que vous ferez|votre quotidien|responsibilities|what you will do|your role|duties)\b/],
  ["profile", /\b(profil|competences|qualifications?|formation|prerequis|ce que nous attendons|ce que nous recherchons|qui etes[- ]vous|environnement technique|requirements|who you are|skills|your profile|savoir[- ](?:faire|etre))\b|^vous$/],
];

/** Rubrique ouverte par cette ligne, et texte qui la suit sur la même ligne (« Profil : Bac+5 »). */
function heading(line: string, folded: string): { zone: Zone; rest: string } | null {
  const colon = folded.indexOf(":");
  const title = (colon >= 0 ? folded.slice(0, colon) : folded).replace(BULLET, "").replace(/[\s?!]+$/, "").trim();
  if (title === "" || title.length > 90 || /[.;]/.test(title)) return null;
  const words = title.split(/\s+/).length;
  // Une phrase longue n'est un titre que si elle annonce une liste (« vos missions seront : »).
  if (words > 7 && !(colon >= 0 && line.slice(colon + 1).trim() === "")) return null;
  if (BULLET.test(line) && colon < 0) return null;
  const zone = HEADINGS.find(([, re]) => re.test(title))?.[0];
  if (!zone) return null;
  // « Une expérience similaire serait souhaitée » : une phrase, pas un titre.
  if ((zone === "desired" || zone === "required") && /\b(?:est|sont|serait|seraient|une?|is|are)\b/.test(title)) return null;
  // « Formation Bac+5 exigée », « Compétences en Excel » : du contenu, pas un titre.
  if (colon < 0 && (/\d/.test(title) || scanTerms(line, folded, BASE_MATCHER).length > 0)) return null;
  return { zone, rest: colon >= 0 ? line.slice(colon + 1).trim() : "" };
}

// --- Termes ---------------------------------------------------------------------------

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const wordPattern = (w: string) => (/^[a-z']{4,}$/.test(w) && !/[sx]$/.test(w) ? `${escape(w)}s?` : escape(w));
const aliasPattern = (alias: string) => alias.split(/[\s-]+/).map(wordPattern).join("[\\s-]+");

interface Matcher {
  folded: RegExp;
  exact: RegExp | null;
  terms: Map<string, { category: RequirementCategory; label: string }>;
}

interface Alias {
  alias: string;
  exact: boolean;
  category: RequirementCategory;
  label: string;
}

/** Clé commune à un alias et au texte trouvé : sans espaces, tirets ni pluriel. */
const keyOf = (s: string) =>
  s
    .split(/[\s-]+/)
    .map((w) => (/^[a-z']{5,}$/.test(w) ? w.replace(/s$/, "") : w))
    .join(" ");

function buildMatcher(aliases: Alias[]): Matcher {
  const terms: Matcher["terms"] = new Map();
  const regex = (list: Alias[]) =>
    new RegExp(
      `(?<![\\p{L}\\p{N}])(?:${list
        .map((a) => (a.exact ? a.alias : foldSame(a.alias)))
        .sort((a, b) => b.length - a.length)
        .map(aliasPattern)
        .join("|")})(?![\\p{L}\\p{N}+#])`,
      "gu",
    );
  for (const a of aliases) {
    const key = (a.exact ? "=" : "") + keyOf(a.exact ? a.alias : foldSame(a.alias));
    if (!terms.has(key)) terms.set(key, { category: a.category, label: a.label });
  }
  const exact = aliases.filter((a) => a.exact);
  return { folded: regex(aliases.filter((a) => !a.exact)), exact: exact.length > 0 ? regex(exact) : null, terms };
}

const BASE_ALIASES: Alias[] = (Object.keys(VOCABULARY) as TermCategory[]).flatMap((category) =>
  VOCABULARY[category].flatMap((entry) => {
    const parts = entry.split("|");
    const label = (parts[0] ?? "").replace(/^=/, "");
    return parts.map((p) => ({ alias: p.replace(/^=/, ""), exact: p.startsWith("="), category, label }));
  }),
);
const BASE_MATCHER = buildMatcher(BASE_ALIASES);

interface Hit {
  category: RequirementCategory;
  label: string;
  start: number;
  end: number;
}

/** Termes d'une phrase ; en cas de chevauchement, le plus long l'emporte. */
function scanTerms(text: string, folded: string, m: Matcher): Hit[] {
  const hits: Hit[] = [];
  const collect = (source: string, re: RegExp, prefix: string) => {
    for (const match of source.matchAll(re)) {
      const term = m.terms.get(prefix + keyOf(match[0]));
      if (term) hits.push({ ...term, start: match.index, end: match.index + match[0].length });
    }
  };
  collect(folded, m.folded, "");
  if (m.exact) collect(text, m.exact, "=");
  return withoutOverlap(hits);
}

function withoutOverlap(hits: Hit[]): Hit[] {
  const kept: Hit[] = [];
  for (const h of [...hits].sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start)) {
    if (!kept.some((k) => h.start < k.end && k.start < h.end)) kept.push(h);
  }
  return kept.sort((a, b) => a.start - b.start);
}

// --- Pour la correspondance avec le profil (L17) ---------------------------------------------

export type TermMatcher = Matcher;
/** Au-delà, une exigence est une phrase : la chercher telle quelle n'aurait pas de sens. */
const LITERAL_MAX_WORDS = 4;

/** Vocabulaire, plus les exigences courtes qu'il ne connaît pas (cherchées telles quelles). */
export function termMatcher(requirements: readonly { category: RequirementCategory; label: string }[]): TermMatcher {
  const literal = requirements
    .filter((r) => ["skill", "tool", "technology", "certification", "quality"].includes(r.category))
    .map((r) => ({ category: r.category, label: r.label.trim().normalize("NFC") }))
    .filter((r) => r.label.length >= 2 && r.label.split(/\s+/).length <= LITERAL_MAX_WORDS && termsIn(r.label, BASE_MATCHER).length === 0);
  return literal.length === 0 ? BASE_MATCHER : buildMatcher([...literal.map((r) => ({ ...r, alias: r.label, exact: false })), ...BASE_ALIASES]);
}

/** Libellés des termes reconnus dans un texte du profil ou d'une exigence. */
export function termsIn(text: string, matcher: TermMatcher): string[] {
  const clean = text.normalize("NFC");
  return [...new Set(scanTerms(clean, foldSame(clean), matcher).map((h) => h.label))];
}

/** Nombre de mentions de chaque terme dans un texte. */
export function countTerms(text: string, matcher: TermMatcher): Map<string, number> {
  const clean = text.normalize("NFC");
  const counts = new Map<string, number>();
  for (const h of scanTerms(clean, foldSame(clean), matcher)) counts.set(h.label, (counts.get(h.label) ?? 0) + 1);
  return counts;
}

/** `term` est écrit tel quel dans `text`, pas à l'intérieur d'un autre mot (casse et accents ignorés). */
export function citesLiterally(text: string, term: string): boolean {
  const folded = foldSame(text.normalize("NFC"));
  const t = foldSame(term.normalize("NFC")).trim();
  const isWord = (c: string | undefined) => c !== undefined && /[a-z0-9]/.test(c);
  for (let i = folded.indexOf(t); t !== "" && i >= 0; i = folded.indexOf(t, i + 1)) if (!isWord(folded[i - 1]) && !isWord(folded[i + t.length])) return true;
  return false;
}

/** Années demandées ; pour « 3 à 5 ans », le minimum. */
export function yearsIn(label: string): number | null {
  const first = [...foldSame(label).matchAll(YEARS)][0]?.[1];
  if (first === undefined) return null;
  const n = NUMBER_VALUE[first] ?? Number(first);
  return Number.isFinite(n) ? n : null;
}

/** Langue reconnue dans un libellé (« Anglais courant » → « Anglais »). */
export function languageOf(label: string): string | null {
  const m = [...foldSame(label.normalize("NFC")).matchAll(LANGUAGE)][0];
  return LANGUAGES[m?.[1] ?? ""] ?? null;
}

// --- Diplômes, expérience, langues ---------------------------------------------------------

const DEGREE =
  /\bbac\s*\+\s*\d(?:\s*(?:a|\/|-|ou)\s*(?:bac\s*)?\+?\s*\d(?!\s*an))?|\bmaster(?:\s*[12])?\b(?!\s*class)|\bmastere\b|\blicence\s+(?:pro\b|professionnelle|en\b|\d)|(?<=\b(?:etudiante?|diplome|titulaire|niveau) (?:en |d'une |de )?)licence\b|\bbts\b|\bdut\b|\becoles? d'ingenieurs?|\bdiplome d'ingenieur|\bdoctorat\b|\bbaccalaureat\b|\bbachelor(?:'s degree)?|\bmaster's degree|\bphd\b/g;
const NUMBER = "(?:\\d{1,2}|un|une|deux|trois|quatre|cinq|six|sept|huit|dix|one|two|three|five)";
const YEARS = new RegExp(`\\b(${NUMBER})(?:\\s*(?:a|-|ou|to)\\s*(${NUMBER}))?\\s*(?:\\+\\s*)?(?:ans?|annees?|years?)\\b`, "g");
const FIRST_EXPERIENCE = /\bpremieres? experiences?(?: (?:professionnelles?|significatives?|reussies?|similaires?))?/g;
const NUMBER_VALUE: Record<string, number> = { un: 1, une: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, cinq: 5, five: 5, six: 6, sept: 7, huit: 8, dix: 10 };

const LANGUAGES: Record<string, string> = {
  anglais: "Anglais", english: "Anglais", francais: "Français", french: "Français", espagnol: "Espagnol", spanish: "Espagnol",
  allemand: "Allemand", german: "Allemand", italien: "Italien", italian: "Italien", portugais: "Portugais", neerlandais: "Néerlandais",
  arabe: "Arabe", chinois: "Chinois", mandarin: "Chinois", japonais: "Japonais", russe: "Russe",
};
const LANGUAGE = new RegExp(`\\b(${Object.keys(LANGUAGES).join("|")})\\b(?:\\s*[(:]?\\s*(?:niveau\\s+)?(courant|bilingue|professionnel|technique|natif|fluent|[abc][12])\\b)?`, "g");
/** « droit français », « marché allemand » : un adjectif, pas une langue demandée. */
const NOT_A_LANGUAGE = /\b(?:marche|droit|groupe|client|territoire|siege|leader|etat|gouvernement|numero|fabricant|editeur|acteur|public|titre|passeport)s? $/;

function phraseFrom(text: string, start: number, end: number): string {
  const rest = text.slice(end);
  const stop = rest.search(/[,;.(:]|\s(?:exig|obligatoire|requis|indispensable|souhait|appréci|serait|est |sont |et vous|et tu|et avez|required|preferred)/i);
  const tail = stop < 0 ? rest : rest.slice(0, stop);
  return clip(text.slice(start, end) + (tail.length > 80 ? "" : tail), 140).trim();
}

const YEARS_CONTEXT = /experience/;
const ABOUT_COMPANY = /\b(nous|notre|nos|cabinet|societe|groupe|entreprise|depuis|creee?|fort de|forte de)\b/;
const ABOUT_CANDIDATE = /\b(vous|votre|tu|profil|candidat|minimum|au moins|exige|requis|souhaite|you|at least)\b/;

function scanPatterns(text: string, folded: string): Hit[] {
  const hits: Hit[] = [];
  // « CAP » en capitales seulement : « garder le cap » n'est pas un diplôme.
  const degree = [...folded.matchAll(DEGREE)][0] ?? [...text.matchAll(/\b(?:CAP|BEP|BUT)\b/g)][0];
  if (degree) {
    const start = degree.index;
    hits.push({ category: "degree", label: phraseFrom(text, start, start + degree[0].length), start, end: start + degree[0].length });
  }
  const aboutUs = ABOUT_COMPANY.test(folded) && !ABOUT_CANDIDATE.test(folded);
  if (YEARS_CONTEXT.test(folded) && !aboutUs) {
    const years = [...folded.matchAll(YEARS)][0] ?? [...folded.matchAll(FIRST_EXPERIENCE)][0];
    if (years) {
      const start = years.index;
      const label = phraseFrom(text, start, start + years[0].length);
      hits.push({ category: "experience", label: label.charAt(0).toUpperCase() + label.slice(1), start, end: start + years[0].length });
    }
  }
  for (const m of folded.matchAll(LANGUAGE)) {
    if (NOT_A_LANGUAGE.test(folded.slice(0, m.index))) continue;
    const name = LANGUAGES[m[1] ?? ""] ?? "";
    const level = m[2] === "fluent" ? "courant" : m[2];
    const label = !level ? name : /^[abc][12]$/.test(level) ? `${name} ${level.toUpperCase()}` : `${name} ${level}`;
    hits.push({ category: "language", label, start: m.index, end: m.index + m[0].length });
  }
  return hits;
}

// --- Importance ----------------------------------------------------------------------------

interface Cue {
  importance: Importance;
  start: number;
  end: number;
  /** « idéalement X » porte sur la suite ; « X souhaité » sur ce qui précède. */
  before: boolean;
}

const NEGATED = "(?:n'est |ne sont )?(?:pas|non|nullement)\\s+(?:obligatoires?|requis(?:e|es)?|necessaires?|exige(?:e|es|s)?|indispensables?)";
const CUES: readonly [Importance, RegExp, boolean][] = [
  ["complementary", new RegExp(`\\b${NEGATED}\\b`, "g"), false],
  // « Aucune connaissance de X n'est exigée ».
  ["complementary", /\b(?:n'est|ne sont|n'etant) (?:obligatoires?|requis(?:e|es)?|necessaires?|exige(?:e|es|s)?|indispensables?)\b/g, false],
  ["complementary", /\b(?:(?:est|sont|serait|seraient|constitue|constituerait) )?(?:un (?:vrai |reel )?(?:plus|atout)|un bonus|des atouts|a plus|facultati(?:f|ve|fs|ves)|optionnel(?:le|s|les)?|optional)\b/g, false],
  ["desired", /\b(?:souhaite(?:e|es|s)?|souhaitables?|apprecie(?:e|es|s)?|preferred|recommande(?:e|es|s)?)\b/g, false],
  ["desired", /\b(?:idealement|de preference|ideally|preferably)\b/g, true],
  ["mandatory", /\b(?:obligatoires?|exige(?:e|es|s)?|requis(?:e|es)?|indispensables?|imperati(?:f|ve|fs|ves)|necessaires?|required|mandatory)\b/g, false],
  ["mandatory", /\b(?:imperativement|obligatoirement|vous (?:justifiez|maitrisez)|titulaire (?:de |d')|tu maitrises|must (?:have|know)|you must)\b/g, true],
];
/** Tournure ferme mais moins nette : cède devant tout autre indice de la phrase. */
const SOFT_MANDATORY = /\bmaitrise (?:de|d'|du|des|avancee|parfaite|confirmee)|\bau moins\b|\bminimum\b|\bat least\b/g;

function cuesOf(folded: string): Cue[] {
  const cues: Cue[] = [];
  for (const [importance, re, before] of CUES) {
    for (const m of folded.matchAll(re)) {
      const start = m.index;
      const end = start + m[0].length;
      if (cues.some((c) => start < c.end && c.start < end)) continue;
      // « il est indispensable de connaître X », « Requis : X » : l'indice précède.
      cues.push({ importance, start, end, before: before || /^\s*(?::|de |d'|que |qu')/.test(folded.slice(end)) });
    }
  }
  return cues.sort((a, b) => a.start - b.start);
}

function importanceOf(hit: Hit, cues: Cue[], text: string, folded: string, zone: Zone): Pick<FoundRequirement, "importance" | "cue"> {
  const next = cues.find((c) => c.start >= hit.end);
  const previous = cues.filter((c) => c.end <= hit.start).at(-1);
  const cue = next && !next.before ? next : previous?.before ? previous : undefined;
  if (cue) return { importance: cue.importance, cue: text.slice(cue.start, cue.end) };
  if (zone === "required") return { importance: "mandatory", cue: "titre de la rubrique" };
  if (zone === "desired") return { importance: "desired", cue: "titre de la rubrique" };
  if (zone === "complementary") return { importance: "complementary", cue: "titre de la rubrique" };
  if (cues.length === 0 && zone !== "missions" && hit.category !== "quality") {
    const soft = [...folded.matchAll(SOFT_MANDATORY)][0];
    if (soft) return { importance: "mandatory", cue: text.slice(soft.index, soft.index + soft[0].length).trim() };
  }
  return { importance: "to_confirm", cue: null };
}

const RANK: Record<Importance, number> = { mandatory: 3, desired: 2, complementary: 1, to_confirm: 0 };

/** Même exigence citée deux fois : l'indice le plus net l'emporte ; deux indices contraires, à confirmer. */
function merge(a: FoundRequirement, b: FoundRequirement): FoundRequirement {
  if (a.importance === null || b.importance === null || a.importance === b.importance) return a;
  if (a.cue !== null && b.cue !== null) return { ...a, importance: "to_confirm", cue: null };
  return RANK[b.importance] > RANK[a.importance] ? b : a;
}

// --- Entreprise, lieu, contrat, niveau ---------------------------------------------------------

const LABELLED = {
  company: /^(?:entreprise|societe|employeur|company|employer)\s*:\s*/,
  location: /^(?:lieu(?: de travail| du poste)?|localisation|ville|location)\s*:\s*/,
  contract: /^(?:type de contrat|contrat|contract(?: type)?)\s*:\s*/,
};
const RECRUITS = /^(?:(?:La|Le|L['’])\s*(?:société|entreprise)\s+|L['’])?([\p{Lu}][\p{L}\p{N}&'’. -]{1,60}?),?\s+(?:recrute|recherche|is hiring|is looking for)\b/u;
const NAMED = /^(?:Le |La )?((?:Cabinet|Groupe|Studio|Agence|Clinique|Mairie|Atelier|Société|Banque|Maison) (?:d[eu]s? |de la |d')?\p{Lu}[\p{L}\p{N}'’-]{1,40})/u;
const NOT_A_COMPANY = /^(?:nous|on|notre|nos|vous|il|elle|we|our|un|une|cette|ce)\b/;
const PLACE = "(\\p{Lu}[\\p{L}'’]{1,30}(?:[ -](?:(?:sur|sous|en|la|le|les|de|du|des)[ -]){0,2}(?:d')?\\p{Lu}[\\p{L}'’]{1,30}){0,4}(?:\\s\\(\\d{2,5}\\))?)";
const BASED = new RegExp(`(?:bas[ée]e?s?|situ[ée]e?s?|interviendrez|travaillerez|alternance|CDI|CDD|stage|based)\\s+(?:à|a|in)\\s+${PLACE}`, "u");
const WITH_CODE = /(\p{Lu}[\p{L}'’]{1,30}(?:[ -]\p{Lu}[\p{L}'’]{1,30}){0,3}\s\(\d{2}(?:\d{3})?\))/u;

const CONTRACTS: readonly [Contract, RegExp][] = [
  ["student_job", /\b(?:job|emploi) etudiant/],
  ["internship", /\b(?:stage|stagiaire|internship)\b/],
  ["apprenticeship", /\b(?:alternance|alternante?|apprentissage|apprentie?|contrat pro(?:fessionnalisation)?|apprenticeship)\b/],
  ["fixed_term", /\b(?:cdd|duree determinee|fixed[- ]term)\b/],
  ["temporary", /\b(?:interim|interimaire|temporary)\b/],
  ["freelance", /\b(?:freelance|independant)\b/],
  ["permanent", /\b(?:cdi|duree indeterminee|permanent)\b/],
];
const LATER = /\b(?:issue|possible|possibilite|embauche|evolution|perspective)\b/;
const contractsIn = (folded: string) => CONTRACTS.filter(([, re]) => re.test(folded)).map(([c]) => c);

const levelFromYears = (n: number): Level => (n <= 2 ? "junior" : n <= 4 ? "intermediate" : n <= 9 ? "senior" : "expert");

function levelOf(title: string, contract: Contract | null, experience: FoundRequirement | undefined, lines: Line[]): Found<Level> | null {
  if (contract === "internship" || contract === "apprenticeship") {
    const source = lines.find((l) => contractsIn(l.folded).includes(contract));
    return { value: "student", quote: source ? clip(source.text, QUOTE_MAX) : title };
  }
  const t = foldSame(title);
  if (/\b(?:junior|debutante?)\b/.test(t)) return { value: "junior", quote: title };
  if (experience) {
    const years = [...foldSame(experience.label).matchAll(YEARS)][0];
    const n = years?.[1] === undefined ? null : (NUMBER_VALUE[years[1]] ?? Number(years[1]));
    if (n !== null && Number.isFinite(n)) return { value: levelFromYears(n), quote: experience.quote };
  }
  if (/\b(?:senior|confirmee?)\b/.test(t)) return { value: "senior", quote: title };
  if (/\bexperte?\b/.test(t)) return { value: "expert", quote: title };
  return null;
}

interface Line {
  text: string;
  folded: string;
  zone: Zone;
}

/** Lignes non vides ; une phrase coupée par la mise en page d'un PDF est recollée. */
function joinWrapped(text: string): string[] {
  const lines: string[] = [];
  let previousRaw = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const last = lines.length - 1;
    // Ligne longue, sans ponctuation finale, suivie d'une minuscule : même phrase.
    if (previousRaw.length >= 60 && /^[\p{Ll}(]/u.test(line) && !/[.!?;:]$/.test(previousRaw)) lines[last] = `${lines[last] ?? ""} ${line}`;
    else if (line !== "") lines.push(line);
    previousRaw = line;
  }
  return lines;
}

function readLines(text: string): { all: Line[]; body: Line[] } {
  const all: Line[] = [];
  const body: Line[] = [];
  let zone: Zone = "intro";
  for (const line of joinWrapped(text)) {
    const folded = foldSame(line);
    const h = heading(line, folded);
    if (h) zone = h.zone;
    all.push({ text: line, folded, zone });
    const content = h ? h.rest : line;
    if (content !== "") body.push({ text: content, folded: foldSame(content), zone });
  }
  return { all, body };
}

/** Intitulé probable : une des premières lignes, courte, qui n'est ni une rubrique ni une phrase. */
export function guessTitle(raw: string): string | null {
  const lines = raw.normalize("NFC").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 4);
  for (const line of lines) {
    const folded = foldSame(line);
    if (heading(line, folded) || /[.:!]$/.test(line) || line.length < 4 || line.length > 110) continue;
    if (Object.values(LABELLED).some((re) => re.test(folded)) || RECRUITS.test(line) || BULLET.test(line)) continue;
    return line;
  }
  return null;
}

export function analyzeOffer(rawText: string, title: string, known: readonly KnownTerm[] = []): OfferAnalysis {
  const { all, body } = readLines(rawText.normalize("NFC"));
  const extra = known.filter((t) => t.label.trim().length >= 2).map((t) => ({ alias: t.label.trim().normalize("NFC"), exact: false, ...t }));
  // Les termes ajoutés par l'utilisateur passent en premier : son classement l'emporte.
  const matcher = extra.length > 0 ? buildMatcher([...extra, ...BASE_ALIASES]) : BASE_MATCHER;

  const found = new Map<string, FoundRequirement>();
  const missions: FoundRequirement[] = [];
  const unmatched: string[] = [];
  const add = (r: FoundRequirement) => {
    const key = `${r.category}|${foldSame(r.label)}`;
    const old = found.get(key);
    found.set(key, old ? merge(old, r) : r);
  };

  for (const line of body) {
    // L'intitulé du poste n'est pas une exigence.
    if (line.zone === "ignored" || line.text === title.trim()) continue;
    for (const sentence of sentences(line.text.replace(BULLET, ""))) {
      const quote = clip(sentence, QUOTE_MAX);
      const folded = foldSame(sentence);
      // « Nos consultants utilisent Jira » : l'entreprise se décrit, elle ne demande rien.
      if (line.zone === "intro" && ABOUT_COMPANY.test(folded) && !ABOUT_CANDIDATE.test(folded)) continue;
      if (line.zone === "missions" && !/:$/.test(sentence) && missions.length < MISSIONS_MAX) {
        missions.push({ category: "mission", label: clip(sentence.replace(/[.;]$/, ""), LABEL_MAX), importance: null, quote, cue: null });
      }
      const cues = cuesOf(folded);
      const patterns = scanPatterns(sentence, folded);
      const hits = withoutOverlap([...scanTerms(sentence, folded, matcher), ...patterns]).filter(
        // « en autonomie » dans une mission décrit le travail, pas une qualité demandée.
        (h) => !(h.category === "quality" && line.zone === "missions"),
      );
      for (const h of hits) add({ category: h.category, label: h.label, quote, ...importanceOf(h, cues, sentence, folded, line.zone) });
      if (hits.length === 0 && line.zone !== "missions" && line.zone !== "intro" && !/:$/.test(sentence)) unmatched.push(quote);
    }
  }

  const requirements = [...found.values()].slice(0, REQUIREMENTS_MAX - missions.length);
  const contractType = findContract(all, title);
  return {
    company: findCompany(all),
    location: findLocation(all),
    contractType,
    experienceLevel: levelOf(title, contractType?.value ?? null, requirements.find((r) => r.category === "experience"), all),
    requirements: [...requirements, ...missions],
    unmatched: [...new Set(unmatched)],
  };
}

const SHORT_MAX = 120;
function labelled(lines: Line[], re: RegExp): Found<string> | null {
  for (const l of lines) {
    const m = re.exec(l.folded);
    const value = m ? l.text.slice(m[0].length).trim() : "";
    if (value !== "" && [...value].length <= SHORT_MAX) return { value, quote: l.text };
  }
  return null;
}

/** Début de ligne où chercher un nom ou un lieu : borne le temps des expressions régulières. */
const headOf = (l: Line) => l.text.slice(0, 300);

function findCompany(lines: Line[]): Found<string> | null {
  const direct = labelled(lines, LABELLED.company);
  if (direct) return direct;
  for (const re of [RECRUITS, NAMED]) {
    for (const l of lines) {
      const name = re.exec(headOf(l))?.[1]?.trim();
      if (name && !NOT_A_COMPANY.test(foldSame(name))) return { value: name, quote: clip(l.text, QUOTE_MAX) };
    }
  }
  return null;
}

function findLocation(lines: Line[]): Found<string> | null {
  const direct = labelled(lines, LABELLED.location);
  if (direct) return direct;
  for (const re of [BASED, WITH_CODE]) {
    for (const l of lines) {
      const place = re.exec(headOf(l))?.[1]?.trim();
      if (place) return { value: place, quote: clip(l.text, QUOTE_MAX) };
    }
  }
  return null;
}

/** Contrat écrit dans une ligne « Contrat : », sinon dans l'intitulé, sinon s'il n'y en a qu'un seul. */
function findContract(lines: Line[], title: string): Found<Contract> | null {
  const direct = labelled(lines, LABELLED.contract);
  const inDirect = direct ? contractsIn(foldSame(direct.value)) : [];
  if (direct && inDirect.length === 1 && inDirect[0]) return { value: inDirect[0], quote: direct.quote };
  const inTitle = contractsIn(foldSame(title));
  if (inTitle.length === 1 && inTitle[0]) return { value: inTitle[0], quote: title };
  const seen = new Map<Contract, string>();
  for (const l of lines) {
    if (l.zone === "ignored" || l.zone === "profile" || LATER.test(l.folded)) continue;
    for (const c of contractsIn(l.folded)) if (!seen.has(c)) seen.set(c, clip(l.text, QUOTE_MAX));
  }
  const only = [...seen][0];
  return seen.size === 1 && only ? { value: only[0], quote: only[1] } : null;
}
