/**
 * Correspondance entre une offre et le profil (L17, §4.5), par règles.
 *
 * Principes, vérifiés par `match.test.ts` :
 * - pas de preuve dans le profil, pas de correspondance « directe » ;
 * - un niveau, un statut ou une durée n'est jamais relevé ni arrondi à
 *   l'avantage du candidat ;
 * - un projet n'est jamais présenté comme un emploi, ni une formation en cours
 *   comme obtenue ;
 * - chaque résultat donne sa raison et ses preuves.
 *
 * Rien n'est enregistré : le rapport est recalculé à partir du profil actuel.
 */
import type { Certification, Education, Experience, Importance, Language, Project, Requirement, Skill, SourceType } from "../../lib/ipc";
import type { ProfileData, RUBRIC_ROUTE } from "../profile/gaps";
import { foldSame, languageOf, termMatcher, termsIn, yearsIn, type TermMatcher } from "./analyze";
import { FAMILIES, IMPLIES } from "./related";

export const MATCH_STATUSES = ["direct", "transferable", "partial", "absent", "to_confirm"] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export type ProofRubric = keyof typeof RUBRIC_ROUTE;

export interface Proof {
  rubric: ProofRubric;
  entityId: string;
  /** Intitulé de l'entrée du profil. */
  label: string;
  /** Nature et statut, tels que déclarés : « Projet personnel », « En cours »… */
  detail: string;
  /** Passage du profil qui contient le terme. */
  excerpt: string | null;
}

export interface MatchResult {
  requirement: Requirement;
  status: MatchStatus;
  reason: string;
  proofs: Proof[];
  /** Ce que l'utilisateur peut faire dans son profil, si c'est utile. */
  advice: { text: string; route: (typeof RUBRIC_ROUTE)[ProofRubric] } | null;
}

export interface ProfileElement {
  rubric: ProofRubric;
  entityId: string;
  label: string;
  detail: string;
  /** Exigences couvertes au moins en partie par cette entrée. */
  requirements: string[];
}

export interface MatchReport {
  /** Obligatoires absentes d'abord, puis par importance. */
  results: MatchResult[];
  counts: Record<MatchStatus, number>;
  highlights: ProfileElement[];
  secondary: ProfileElement[];
}

type Outcome = Omit<MatchResult, "requirement">;
const outcome = (status: MatchStatus, reason: string, proofs: Proof[] = [], advice: MatchResult["advice"] = null): Outcome => ({ status, reason, proofs, advice });

// --- Entrées du profil ------------------------------------------------------------

const KIND: Record<Experience["kind"], string> = {
  job: "Emploi",
  internship: "Stage",
  apprenticeship: "Alternance",
  academic_project: "Projet académique",
  personal_project: "Projet personnel",
  volunteer: "Bénévolat",
  freelance: "Mission indépendante",
};
const MASTERY: Record<Skill["masteryStatus"], string> = {
  theoretical: "étudiée théoriquement",
  lab: "pratiquée en laboratoire",
  project: "utilisée en projet",
  professional: "utilisée professionnellement",
  learning: "en cours d'apprentissage",
};
const EDUCATION_STATUS: Record<Education["status"], string> = { obtained: "Diplôme obtenu", in_progress: "Formation en cours", interrupted: "Formation interrompue" };
const CERTIFICATION_STATUS: Record<Certification["status"], string> = {
  obtained: "Certification obtenue",
  in_progress: "Certification en cours",
  planned: "Certification prévue",
};
const projectDetail = (p: Project) =>
  `${p.kind === "personal" ? "Projet personnel" : "Projet académique"}${p.status === "abandoned" ? ", abandonné" : p.status === "in_development" ? ", en développement" : ""}`;

const proof = {
  experience: (e: Experience, excerpt: string | null = null): Proof => ({
    rubric: "experience", entityId: e.id, label: e.organization ? `${e.title} — ${e.organization}` : e.title, detail: KIND[e.kind], excerpt,
  }),
  project: (p: Project, excerpt: string | null = null): Proof => ({ rubric: "project", entityId: p.id, label: p.name, detail: projectDetail(p), excerpt }),
  education: (e: Education, excerpt: string | null = null): Proof => ({
    rubric: "education", entityId: e.id, label: [e.degree, e.specialty].filter(Boolean).join(", ") || e.institution, detail: EDUCATION_STATUS[e.status], excerpt,
  }),
  certification: (c: Certification): Proof => ({ rubric: "certification", entityId: c.id, label: c.name, detail: CERTIFICATION_STATUS[c.status], excerpt: null }),
  skill: (s: Skill): Proof => ({ rubric: "skill", entityId: s.id, label: s.name, detail: `Compétence ${MASTERY[s.masteryStatus]}`, excerpt: s.usageContext }),
  language: (l: Language): Proof => ({
    rubric: "language", entityId: l.id, label: l.name, detail: l.overallLevel === null ? "Niveau non indiqué" : l.overallLevel === "native" ? "Langue maternelle" : `Niveau ${l.overallLevel}`, excerpt: null,
  }),
};

// --- Où chaque terme apparaît -------------------------------------------------------

interface TermEvidence {
  /** Utilisé dans une expérience ou un projet mené à bien ou en cours. */
  used: Proof[];
  /** Vu en formation, certifié ou essayé dans un projet abandonné. */
  known: Proof[];
  /** Certification ou formation prévue : signalée, jamais comptée. */
  planned: Proof[];
  skills: Skill[];
  inSummary: boolean;
}

const emptyEvidence = (): TermEvidence => ({ used: [], known: [], planned: [], skills: [], inSummary: false });

function indexProfile(d: ProfileData, matcher: TermMatcher): Map<string, TermEvidence> {
  const index = new Map<string, TermEvidence>();
  /** `implied` : le terme n'est pas cité, il découle d'un autre (Django → Python). */
  const visit = (text: string | null, add: (e: TermEvidence, implied: boolean) => void) => {
    if (!text) return;
    const cited = termsIn(text, matcher);
    const terms = new Set<string>();
    const collect = (t: string) => {
      if (terms.has(t)) return;
      terms.add(t);
      IMPLIES[t]?.forEach(collect);
    };
    cited.forEach(collect);
    for (const t of terms) {
      const entry = index.get(t) ?? emptyEvidence();
      index.set(t, entry);
      add(entry, !cited.includes(t));
    }
  };
  /** Une seule preuve par entrée : la première citation suffit. */
  const push = (list: Proof[], p: Proof) => {
    if (!list.some((x) => x.entityId === p.entityId)) list.push(p);
  };
  for (const e of d.experiences)
    for (const text of [e.title, e.tools, ...e.items.map((i) => i.text)]) visit(text, (t) => push(t.used, proof.experience(e, text === e.title ? null : text)));
  for (const p of d.projects)
    for (const text of [p.technologies, p.name, p.contributions, p.results, p.description])
      visit(text, (t) => push(p.status === "abandoned" ? t.known : t.used, proof.project(p, text === p.name ? null : text)));
  for (const e of d.education) {
    if (e.status === "interrupted") continue;
    for (const text of [e.degree, e.specialty, e.description]) visit(text, (t) => push(t.known, proof.education(e, text === e.description ? text : null)));
  }
  for (const c of d.certifications) visit(c.name, (t) => push(c.status === "planned" ? t.planned : t.known, proof.certification(c)));
  for (const s of d.skills)
    visit(s.name, (t, implied) => {
      // Apprendre Flask ne diminue pas un Python déjà pratiqué : simple connaissance.
      if (implied && isLimited(s)) push(t.known, proof.skill(s));
      else t.skills.push(s);
    });
  for (const text of [d.profile.headline, d.profile.careerSummary, d.profile.careerObjective]) visit(text, (t) => void (t.inSummary = true));
  return index;
}

/** Compétence que le candidat déclare lui-même non pratiquée, ou débutante. */
const isLimited = (s: Skill) => (s.masteryStatus !== "professional" && s.masteryStatus !== "project") || s.declaredLevel === "beginner";

/** Justificatifs d'une compétence qui existent encore et sont acquis. */
function skillProofs(s: Skill, d: ProfileData): { used: Proof[]; known: Proof[] } {
  const used: Proof[] = [];
  const known: Proof[] = [];
  const find: Record<SourceType, (id: string) => void> = {
    experience: (id) => d.experiences.filter((e) => e.id === id).forEach((e) => used.push(proof.experience(e))),
    project: (id) => d.projects.filter((p) => p.id === id).forEach((p) => (p.status === "abandoned" ? known : used).push(proof.project(p))),
    education: (id) => d.education.filter((e) => e.id === id && e.status === "obtained").forEach((e) => known.push(proof.education(e))),
    certification: (id) => d.certifications.filter((c) => c.id === id && c.status === "obtained").forEach((c) => known.push(proof.certification(c))),
  };
  for (const e of s.evidence) find[e.sourceType](e.sourceId);
  return { used, known };
}

const unique = (proofs: Proof[]) => proofs.filter((p, i) => proofs.findIndex((q) => q.entityId === p.entityId) === i);
const names = (proofs: Proof[]) => [...new Set(proofs.map((p) => p.detail.toLowerCase()))].join(", ");

// --- Compétences, outils, technologies, qualités ---------------------------------------

function matchTerm(term: string, d: ProfileData, index: Map<string, TermEvidence>): Outcome {
  const found = index.get(term) ?? emptyEvidence();
  const backing = found.skills.map((s) => skillProofs(s, d));
  const used = unique([...found.used, ...backing.flatMap((b) => b.used)]);
  const known = unique([...found.known, ...backing.flatMap((b) => b.known)]);
  const declared = found.skills.map(proof.skill);
  // Ce que le candidat déclare lui-même de limité l'emporte sur une simple citation.
  const limited = found.skills.find((s) => s.masteryStatus === "learning" || s.masteryStatus === "theoretical" || s.masteryStatus === "lab");
  const beginner = found.skills.find((s) => s.declaredLevel === "beginner");

  if (limited && used.length + known.length > 0)
    return outcome("partial", `Vous déclarez cette compétence ${MASTERY[limited.masteryStatus]}.`, unique([...declared, ...used, ...known]));
  if (limited) return outcome("partial", `Vous déclarez cette compétence ${MASTERY[limited.masteryStatus]}, sans justificatif.`, declared, addEvidence(limited));
  if (beginner && used.length + known.length > 0) return outcome("partial", "Vous déclarez un niveau débutant.", unique([...declared, ...used, ...known]));
  if (used.length > 0) return outcome("direct", `Documentée dans votre profil : ${names(used)}.`, unique([...used, ...declared]));

  const near = FAMILIES.filter((f) => f.includes(term))
    .flat()
    .map((other) => ({ other, proofs: other === term ? [] : usedDirectly(other, d, index) }))
    .find((n) => n.proofs.length > 0);
  if (known.length > 0) {
    const also = near ? ` Vous utilisez aussi ${near.other}, du même domaine.` : "";
    return outcome("partial", `Connaissance documentée (${names(known)}), sans utilisation décrite.${also}`, unique([...known, ...declared, ...(near?.proofs ?? [])]));
  }
  if (near) return outcome("transferable", `Pas de trace de « ${term} », mais vous utilisez ${near.other}, du même domaine.`, near.proofs);

  const skill = found.skills[0];
  if (skill) return outcome("to_confirm", "Compétence déclarée, sans justificatif valable dans votre profil.", declared, addEvidence(skill));
  if (found.inSummary)
    return outcome("to_confirm", "Citée dans votre présentation seulement, sans expérience ni projet qui la montre.", [], {
      text: `Décrivez où vous avez utilisé « ${term} », dans une expérience ou un projet.`,
      route: "profil/experiences",
    });
  const planned = found.planned[0];
  if (planned) return outcome("absent", `Seulement une certification prévue : « ${planned.label} ». Elle n'est pas comptée.`);
  return outcome("absent", "Aucune trace dans votre profil.");
}

const addEvidence = (s: Skill): MatchResult["advice"] => ({ text: `Rattachez un justificatif (expérience ou projet) à la compétence « ${s.name} ».`, route: "profil/competences" });

/** Preuves d'usage d'un terme voisin, si le candidat ne le déclare pas lui-même limité. */
function usedDirectly(term: string, d: ProfileData, index: Map<string, TermEvidence>): Proof[] {
  const e = index.get(term);
  if (!e || e.skills.some(isLimited)) return [];
  return unique([...e.used, ...e.skills.flatMap((s) => skillProofs(s, d).used)]);
}

const WORST: readonly MatchStatus[] = ["absent", "to_confirm", "partial", "transferable", "direct"];

function matchTerms(r: Requirement, d: ProfileData, index: Map<string, TermEvidence>, matcher: TermMatcher): Outcome {
  const terms = termsIn(r.label, matcher);
  if (terms.length === 0) return outcome("to_confirm", "L'application ne sait pas comparer cette phrase à votre profil : à vous de juger.");
  const parts = terms.map((term) => ({ term, ...matchTerm(term, d, index) }));
  const worst = parts.reduce((a, b) => (WORST.indexOf(b.status) < WORST.indexOf(a.status) ? b : a));
  const { term, ...result } = worst;
  if (r.category === "quality" && result.status === "absent")
    return outcome("to_confirm", "Votre profil ne donne pas d'exemple de cette qualité. Elle se montre par une situation vécue.");
  return parts.length === 1 ? result : { ...result, reason: `${term} : ${result.reason}`, proofs: unique(parts.flatMap((p) => p.proofs)) };
}

// --- Certifications -------------------------------------------------------------------------

/** Rarement notés dans un CV : leur absence ne prouve rien. */
const OFTEN_OMITTED = /^(permis|habilitation)/;

function matchCertification(r: Requirement, d: ProfileData, matcher: TermMatcher): Outcome {
  const wanted = termsIn(r.label, matcher);
  if (wanted.length === 0) return outcome("to_confirm", "L'application ne sait pas comparer cette certification à votre profil : à vous de juger.");
  const holding = (terms: readonly string[]) => d.certifications.filter((c) => termsIn(c.name, matcher).some((t) => terms.includes(t)));
  const same = holding(wanted);
  const obtained = same.filter((c) => c.status === "obtained");
  if (obtained.length > 0) return outcome("direct", "Certification obtenue.", obtained.map(proof.certification));
  const current = same.filter((c) => c.status === "in_progress");
  if (current.length > 0) return outcome("partial", "Certification en cours : elle n'est pas encore obtenue.", current.map(proof.certification));
  const family = FAMILIES.filter((f) => f.some((t) => wanted.includes(t))).flat();
  const near = holding(family.filter((t) => !wanted.includes(t))).filter((c) => c.status === "obtained");
  if (near.length > 0) return outcome("transferable", "Vous avez obtenu une certification proche, mais pas celle demandée.", near.map(proof.certification));
  if (same.length > 0) return outcome("absent", "Certification prévue seulement : elle n'est pas comptée.");
  if (OFTEN_OMITTED.test(foldSame(r.label)))
    return outcome("to_confirm", "Votre profil n'en parle pas.", [], { text: `Si vous avez « ${r.label} », ajoutez-le dans vos certifications.`, route: "profil/certifications" });
  return outcome("absent", "Certification absente de votre profil.");
}

// --- Diplômes ---------------------------------------------------------------------------------

const DEGREE_LEVELS: readonly [RegExp, number][] = [
  [/\bbac\s*\+\s*(\d)/, -1],
  [/\bmaster\s*1\b/, 4],
  [/\b(?:master|mastere|msc|mba|master's)\b|\bingenieurs?\b/, 5],
  [/\b(?:licence|bachelor|but)\b/, 3],
  [/\b(?:bts|dut|deug)\b/, 2],
  [/\b(?:doctorat|phd)\b/, 8],
  [/\bbaccalaureat\b|\bbac\b/, 0],
];

/** Niveau après le bac, d'après la première mention ; `null` si rien n'est reconnu. */
function degreeLevel(text: string): number | null {
  const folded = foldSame(text);
  for (const [re, level] of DEGREE_LEVELS) {
    const m = re.exec(folded);
    if (m) return level === -1 ? Number(m[1]) : level;
  }
  return null;
}

const COMMON = new Set(
  "experience experiences poste postes similaire similaires comparable fonction fonctions domaine minimum moins annee annees years junior senior confirme equivalent niveau diplome diplomes ecole ingenieur ingenieurs master mastere licence bachelor degree baccalaureat professionnelle professionnel premiere significative reussie dans environnement least required charge responsable technicien assistant".split(" "),
);
/** Mots significatifs, réduits à leur début : « développeur » et « développement » se rejoignent. */
const roots = (text: string) =>
  new Set(
    foldSame(text)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 5 && !COMMON.has(w))
      .map((w) => w.slice(0, 6)),
  );
const shares = (a: Set<string>, b: Set<string>) => [...a].some((w) => b.has(w));

function matchDegree(r: Requirement, d: ProfileData): Outcome {
  const wanted = degreeLevel(r.label);
  const advice = { text: "Précisez le niveau de vos diplômes (exemple : « Master », « Bac+5 »).", route: "profil/formations" } as const;
  if (wanted === null) return outcome("to_confirm", "Niveau demandé non reconnu : comparez avec vos formations.");
  const candidates = d.education.filter((e) => e.status !== "interrupted").map((e) => ({ e, level: degreeLevel(`${e.degree ?? ""} ${e.specialty ?? ""}`) }));
  const enough = candidates.filter((c) => c.level !== null && c.level >= wanted);
  const domain = roots(r.label);
  const inDomain = ({ e }: { e: Education }) => domain.size === 0 || shares(domain, roots(`${e.degree ?? ""} ${e.specialty ?? ""} ${e.description ?? ""}`));

  const obtained = enough.filter((c) => c.e.status === "obtained");
  const exact = obtained.filter(inDomain);
  if (exact.length > 0) return outcome("direct", "Diplôme obtenu, de niveau au moins égal à celui demandé.", exact.map((c) => proof.education(c.e)));
  const current = enough.filter((c) => c.e.status === "in_progress");
  const preparing = /\bprepar|\betudiant|\ben cours\b|\bstudent\b/.test(foldSame(r.quote ?? ""));
  const currentExact = current.filter(inDomain);
  if (preparing && currentExact.length > 0) return outcome("direct", "Diplôme en préparation, comme l'offre le demande.", currentExact.map((c) => proof.education(c.e)));
  if (obtained.length > 0)
    return outcome("to_confirm", "Le niveau correspond, mais la spécialité demandée n'apparaît pas dans votre diplôme.", obtained.map((c) => proof.education(c.e)));
  if (currentExact.length > 0) return outcome("partial", "Formation en cours : le diplôme n'est pas encore obtenu.", currentExact.map((c) => proof.education(c.e)));
  if (current.length > 0)
    return outcome("to_confirm", "Formation de ce niveau en cours, non obtenue, dont la spécialité ne correspond pas clairement.", current.map((c) => proof.education(c.e)));
  const unknown = candidates.filter((c) => c.level === null);
  if (unknown.length > 0) return outcome("to_confirm", "Le niveau de vos formations n'est pas reconnu.", unknown.map((c) => proof.education(c.e)), advice);
  const best = candidates.filter((c) => c.e.status === "obtained").sort((a, b) => (b.level ?? 0) - (a.level ?? 0))[0];
  return best
    ? outcome("absent", `Niveau inférieur à celui demandé : votre diplôme le plus élevé est « ${proof.education(best.e).label} ».`)
    : outcome("absent", "Aucun diplôme obtenu de ce niveau dans votre profil.");
}

// --- Expérience ---------------------------------------------------------------------------------

/** Période en mois ; une année seule donne la durée minimale possible. */
function period(e: Experience, today: string): [number, number] | null {
  const at = (iso: string, fallback: number) => {
    const [y = "", m] = iso.split("-");
    return Number(y) * 12 + (m ? Number(m) - 1 : fallback);
  };
  const end = e.isCurrent ? today : e.endDate;
  if (!e.startDate || !end) return null;
  const from = at(e.startDate, 11);
  return [from, Math.max(from, at(end, 0))];
}

/** Mois couverts ; deux périodes simultanées ne comptent qu'une fois. */
function months(list: Experience[], today: string): number {
  const periods = list.map((e) => period(e, today)).filter((p) => p !== null).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let reached = -Infinity;
  for (const [from, to] of periods) {
    total += Math.max(0, to - Math.max(from, reached));
    reached = Math.max(reached, to);
  }
  return total;
}

function duration(n: number): string {
  const years = Math.floor(n / 12);
  const rest = n % 12;
  const parts = [years > 0 && `${years} an${years > 1 ? "s" : ""}`, rest > 0 && `${rest} mois`].filter(Boolean);
  return parts.length > 0 ? parts.join(" et ") : "moins d'un mois";
}

function matchExperience(r: Requirement, d: ProfileData, offerTitle: string, today: string): Outcome {
  const jobs = d.experiences.filter((e) => e.kind === "job" || e.kind === "freelance");
  const training = d.experiences.filter((e) => e.kind === "internship" || e.kind === "apprenticeship");
  const all = [...jobs, ...training];
  const proofs = (list: Experience[]) => list.map((e) => proof.experience(e));
  if (all.length === 0) return outcome("absent", "Aucun emploi, stage ni alternance dans votre profil. Les projets ne sont pas comptés comme des emplois.");

  const own = roots(r.label);
  const domain = own.size > 0 ? own : roots(offerTitle);
  const related = (e: Experience) => shares(domain, roots([e.title, ...e.items.map((i) => i.text)].join(" ")));
  const years = yearsIn(r.label);

  if (years === null) {
    if (!/premiere/.test(foldSame(r.label))) return outcome("to_confirm", "Durée demandée non reconnue : comparez avec vos expériences.", proofs(all));
    const near = all.filter(related);
    return near.length > 0
      ? outcome("direct", `Expérience dans ce domaine : ${names(proofs(near))}.`, proofs(near))
      : outcome("to_confirm", "Vous avez une expérience, mais rien ne la relie clairement à ce domaine.", proofs(all));
  }

  const wanted = years * 12;
  const relatedJobs = jobs.filter(related);
  const inDomain = months(relatedJobs, today);
  if (inDomain >= wanted) return outcome("direct", `Au moins ${duration(inDomain)} d'emploi dans ce domaine, pour ${duration(wanted)} demandés.`, proofs(relatedJobs));
  const total = months(jobs, today);
  if (total >= wanted) return outcome("to_confirm", `${duration(total)} d'emploi au total, mais ${inDomain > 0 ? `seulement ${duration(inDomain)}` : "rien de clairement rattaché"} dans ce domaine.`, proofs(jobs));
  const undated = all.filter((e) => period(e, today) === null);
  const near = all.filter(related);
  const trained = months(training.filter(related), today);
  if (undated.length > 0)
    return outcome("to_confirm", `Durée impossible à calculer : ${undated.length > 1 ? "des dates manquent" : "une date manque"} dans vos expériences.`, proofs(all), {
      text: "Complétez les dates de vos expériences pour calculer leur durée.",
      route: "profil/experiences",
    });
  // Un emploi sans rapport avec le poste n'est ni compté ni cité comme preuve.
  if (near.length === 0) return outcome("to_confirm", "Aucune de vos expériences n'est clairement rattachée à ce domaine.");
  const parts = [inDomain > 0 && `${duration(inDomain)} d'emploi`, trained > 0 && `${duration(trained)} de stage ou d'alternance`].filter(Boolean);
  return outcome("partial", `${parts.join(" et ") || "Moins d'un mois"} dans ce domaine, pour ${duration(wanted)} demandés.`, proofs(near));
}

// --- Langues ---------------------------------------------------------------------------------------

const CEFR = ["A1", "A2", "B1", "B2", "C1", "C2", "native"] as const;
/** Équivalences d'usage, annoncées dans la raison : une offre ne donne pas toujours un niveau européen. */
const WORD_LEVEL: Record<string, (typeof CEFR)[number]> = { technique: "B1", professionnel: "B2", courant: "C1", bilingue: "C2", natif: "native" };

function matchLanguage(r: Requirement, d: ProfileData): Outcome {
  const name = languageOf(r.label);
  if (name === null) return outcome("to_confirm", "Langue non reconnue : comparez avec votre profil.");
  const mine = d.languages.find((l) => languageOf(l.name) === name);
  if (!mine) return outcome("absent", "Langue absente de votre profil.");
  const proofs = [proof.language(mine)];
  if (mine.overallLevel === null)
    return outcome("to_confirm", "Langue présente dans votre profil, sans niveau global.", proofs, { text: `Indiquez votre niveau global en ${name.toLowerCase()}.`, route: "profil/langues" });

  const label = foldSame(r.label);
  const word = Object.keys(WORD_LEVEL).find((w) => label.includes(w));
  const written = /\b([abc][12])\b/.exec(label) ?? /\b([abc][12])\b/.exec(foldSame(r.quote ?? ""));
  const wanted = written?.[1] ? (written[1].toUpperCase() as (typeof CEFR)[number]) : word ? WORD_LEVEL[word] : undefined;
  const have = CEFR.indexOf(mine.overallLevel);
  const shown = proofs[0]?.detail ?? "";
  if (wanted === undefined)
    return have >= CEFR.indexOf("B1")
      ? outcome("direct", `${shown} ; l'offre ne précise pas le niveau.`, proofs)
      : outcome("partial", `${shown} : un niveau débutant, alors que l'offre demande cette langue.`, proofs);
  const asked = wanted === "native" ? "langue maternelle" : wanted;
  const target = written ? `niveau ${asked} demandé` : `« ${word ?? ""} » correspond en général à ${asked}`;
  return outcome(have >= CEFR.indexOf(wanted) ? "direct" : "partial", `${shown} ; ${target}.`, proofs);
}

// --- Rapport -----------------------------------------------------------------------------------------

const IMPORTANCE_ORDER: Record<Importance, number> = { mandatory: 0, to_confirm: 1, desired: 2, complementary: 3 };

function matchOne(r: Requirement, d: ProfileData, index: Map<string, TermEvidence>, matcher: TermMatcher, title: string, today: string): Outcome {
  switch (r.category) {
    case "certification":
      return matchCertification(r, d, matcher);
    case "degree":
      return matchDegree(r, d);
    case "experience":
      return matchExperience(r, d, title, today);
    case "language":
      return matchLanguage(r, d);
    default:
      return matchTerms(r, d, index, matcher);
  }
}

/** `today` : « AAAA-MM », pour les expériences en cours. */
export function matchOffer(d: ProfileData, requirements: readonly Requirement[], offerTitle: string, today: string): MatchReport {
  const judged = requirements.filter((r) => r.category !== "mission");
  const matcher = termMatcher(judged);
  const index = indexProfile(d, matcher);
  const missing = (r: MatchResult) => (r.requirement.importance === "mandatory" && r.status === "absent" ? 0 : 1);
  const rank = (r: MatchResult) => IMPORTANCE_ORDER[r.requirement.importance ?? "to_confirm"];
  const results = judged
    .map((requirement): MatchResult => ({ requirement, ...matchOne(requirement, d, index, matcher, offerTitle, today) }))
    .sort((a, b) => missing(a) - missing(b) || rank(a) - rank(b));

  const counts: Record<MatchStatus, number> = { direct: 0, transferable: 0, partial: 0, absent: 0, to_confirm: 0 };
  for (const r of results) counts[r.status] += 1;

  const elements: ProfileElement[] = [
    ...d.experiences.map((e) => proof.experience(e)),
    ...d.projects.map((p) => proof.project(p)),
    ...d.education.map((e) => proof.education(e)),
    ...d.certifications.map((c) => proof.certification(c)),
  ].map(({ rubric, entityId, label, detail }) => ({
    rubric,
    entityId,
    label,
    detail,
    requirements: results.filter((r) => r.status !== "to_confirm" && r.proofs.some((p) => p.entityId === entityId)).map((r) => r.requirement.label),
  }));
  return {
    results,
    counts,
    highlights: elements.filter((e) => e.requirements.length > 0).sort((a, b) => b.requirements.length - a.requirements.length),
    secondary: elements.filter((e) => e.requirements.length === 0),
  };
}
