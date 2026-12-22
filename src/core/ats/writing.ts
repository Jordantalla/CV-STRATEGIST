/**
 * Contrôles de rédaction par règles (L21, §7.3, D-037). Seules des règles
 * sûres : longueurs, répétitions, ponctuation, tournures vagues. L'orthographe,
 * la grammaire et la conjugaison ne sont pas vérifiées, et c'est écrit.
 */
import type { AtsReport, CvRenderData, CvSectionKind } from "../../lib/ipc";
import { foldSame, countTerms, termMatcher } from "../offers/analyze";
import { pairSections, PENALTY, type AuditInput, type Finding } from "./structure";

interface Line {
  text: string;
  kind: CvSectionKind;
  /** Ligne composée par l'application (« Outils : … ») : son style n'est pas celui de l'utilisateur. */
  generated: boolean;
}

/** Au-delà, une phrase se relit deux fois. */
export const SENTENCE_MAX = 35;
const SUMMARY_MIN = 8;
const SUMMARY_MAX = 90;
/** Un même terme : au plus tant de fois dans une ligne, et sur tout le CV. */
export const TERM_PER_LINE = 2;
export const TERM_TOTAL = 6;
const SAME_START = 4;

const words = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
const quote = (s: string) => `« ${s.length > 80 ? `${[...s].slice(0, 79).join("")}…` : s} »`;
const quotes = (list: string[]) => `${list.slice(0, 3).map(quote).join(", ")}${list.length > 3 ? ` et ${list.length - 3} de plus` : ""}`;

const VAGUE = /\b(?:etc\b\.?|taches diverses|diverses taches|divers travaux|differentes taches|plusieurs taches|choses)/;
const FIRST_PERSON = /(?:^|[^a-z])(?:je |j'|mon |ma |mes )/;
/** « nous nous », « vous vous » sont corrects. */
const DOUBLED = /(?:^|[^\p{L}\p{N}'-])(\p{L}{2,}) \1(?![\p{L}\p{N}'-])/iu;
const PRONOUNS = new Set(["nous", "vous"]);
const PUNCTUATION = /\S {2,}\S| ,| \.(?:\s|$)|[^\d\s],[^\d\s]|[!?]{2,}|,,|\.\.(?!\.)(?<!\.\.\.)/;

export function auditWriting(draft: AuditInput["draft"], render: CvRenderData, missingInSummary: readonly string[] = []): AtsReport["writing"] {
  const paired = pairSections(draft, render);
  const lines: Line[] = paired.flatMap((p): Line[] => {
    if (p.rendered?.kind === "text") return [{ text: p.rendered.text, kind: p.kind, generated: false }];
    if (p.rendered?.kind !== "entries") return [];
    return p.rendered.entries.flatMap((e) => e.bullets.map((text) => ({ text, kind: p.kind, generated: /^(Outils|Technologies) : |^(Tools|Technologies): /.test(text) })));
  });
  const own = lines.filter((l) => !l.generated);
  if (own.length === 0) return { score: null, findings: [] };

  const findings: Finding[] = [];
  const kinds = [...new Set(own.map((l) => l.kind))];
  /** Une seule remarque par règle et par rubrique, avec des extraits : la note ne plonge pas pour un tic. */
  const each = (rule: string, severity: Finding["severity"], bad: (l: Line) => boolean, message: (extracts: string, n: number) => string, action: string, except: CvSectionKind[] = []) => {
    for (const kind of kinds) {
      if (except.includes(kind)) continue;
      const found = own.filter((l) => l.kind === kind && bad(l)).map((l) => l.text);
      if (found.length > 0) findings.push({ rule, severity, category: "writing", message: message(quotes(found), found.length), action, section: kind });
    }
  };

  // --- Répétitions -------------------------------------------------------------------------
  const seen = new Map<string, Line>();
  const twice = new Set<Line>();
  for (const l of own) {
    const k = foldSame(l.text).replace(/[^a-z0-9]+/g, " ").trim();
    if (k === "") continue; // écriture non latine : rien à comparer
    if (seen.has(k)) twice.add(l);
    else seen.set(k, l);
  }
  each("line_twice", "warning", (l) => twice.has(l), (x) => `Phrase écrite deux fois sur le CV : ${x}.`, "Gardez-la une seule fois, là où elle est la plus utile.");
  each(
    "word_doubled",
    "warning",
    (l) => {
      const m = DOUBLED.exec(l.text);
      return m !== null && !PRONOUNS.has((m[1] ?? "").toLowerCase());
    },
    (x) => `Mot répété par erreur : ${x}.`,
    "Supprimez le mot en trop.",
  );

  const matcher = termMatcher([]);
  const total = new Map<string, number>();
  const crowded = new Map<string, CvSectionKind>();
  const everything = [...lines, ...paired.flatMap((p) => (p.rendered?.kind === "list" ? p.rendered.items.map((text) => ({ text, kind: p.kind })) : []))];
  for (const l of everything)
    for (const [term, n] of countTerms(l.text, matcher)) {
      total.set(term, (total.get(term) ?? 0) + n);
      if (n > TERM_PER_LINE) crowded.set(term, l.kind);
    }
  for (const [term, n] of total) {
    const kind = crowded.get(term);
    if (n > TERM_TOTAL || kind)
      findings.push({
        rule: "term_repeated",
        severity: "warning",
        category: "writing",
        message: `« ${term} » revient ${n} fois${n > TERM_TOTAL ? "" : ", dont plusieurs fois dans la même phrase"} : cela se lit comme un remplissage de mots-clés.`,
        action: "Gardez-le là où il décrit ce que vous avez fait, et retirez les autres mentions.",
        ...(kind ? { section: kind } : {}),
      });
  }

  for (const kind of kinds.filter((k) => k !== "summary")) {
    const starts = new Map<string, number>();
    for (const l of own.filter((x) => x.kind === kind)) {
      const first = foldSame(words(l.text)[0] ?? "").replace(/[^a-z0-9]/g, "");
      if (first.length > 3) starts.set(first, (starts.get(first) ?? 0) + 1);
    }
    for (const [first, n] of starts) {
      if (n < SAME_START) continue;
      const shown = words(own.find((l) => l.kind === kind && foldSame(l.text).startsWith(first))?.text ?? first)[0] ?? first;
      findings.push({ rule: "same_start", severity: "suggestion", category: "writing", message: `${n} lignes commencent par « ${shown} ».`, action: "Variez les débuts de phrase : dites ce que chaque action a de particulier.", section: kind });
    }
  }

  // --- Clarté --------------------------------------------------------------------------------
  each(
    "sentence_long",
    "suggestion",
    (l) => l.text.split(/[.!?;](?:\s|$)|\n/).some((s) => words(s).length > SENTENCE_MAX),
    (x) => `Phrase de plus de ${SENTENCE_MAX} mots : ${x}.`,
    "Coupez-la en deux : une idée par phrase.",
  );
  // Listes de mots françaises : sans objet sur un CV en anglais (L28).
  const french = draft.language !== "en";
  if (french) each("vague", "suggestion", (l) => VAGUE.test(foldSame(l.text)), (x) => `Formulation vague : ${x}.`, "Nommez ce que vous avez fait, avec quoi, pour qui.");
  if (french) each("first_person", "suggestion", (l) => FIRST_PERSON.test(foldSame(l.text)), (x) => `Écrit à la première personne : ${x}.`, "Dans la liste des missions, l'usage est de commencer par un nom ou un verbe.", ["summary"]);
  each("punctuation", "suggestion", (l) => PUNCTUATION.test(l.text), (x) => `Espace ou ponctuation à vérifier : ${x}.`, "Une espace après la virgule, aucune avant ; pas d'espaces ni de signes doublés.");
  each(
    "uppercase",
    "suggestion",
    (l) => {
      const letters = l.text.replace(/[^\p{L}]/gu, "");
      return words(l.text).length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
    },
    (x) => `Écrit entièrement en majuscules : ${x}.`,
    "Écrivez en minuscules, plus faciles à lire.",
  );
  for (const kind of kinds.filter((k) => k !== "summary")) {
    const ends = own.filter((l) => l.kind === kind).map((l) => l.text.trim().endsWith("."));
    if (ends.includes(true) && ends.includes(false) && ends.length > 2)
      findings.push({ rule: "final_period", severity: "suggestion", category: "writing", message: "Certaines lignes finissent par un point, d'autres non.", action: "Choisissez l'un ou l'autre pour toute la rubrique.", section: kind });
  }

  // --- Présentation et expériences ------------------------------------------------------------
  const summary = own.find((l) => l.kind === "summary");
  if (summary) {
    const n = words(summary.text).length;
    if (n < SUMMARY_MIN) findings.push({ rule: "summary_short", severity: "suggestion", category: "writing", message: `Présentation très courte (${n} mot${n > 1 ? "s" : ""}).`, action: "Dites en deux ou trois phrases qui vous êtes, ce que vous savez faire et ce que vous cherchez.", section: "summary" });
    if (n > SUMMARY_MAX) findings.push({ rule: "summary_long", severity: "suggestion", category: "writing", message: `Présentation longue (${n} mots).`, action: `Visez moins de ${SUMMARY_MAX} mots : le recruteur la lit en quelques secondes.`, section: "summary" });
    if (missingInSummary.length > 0)
      findings.push({
        rule: "summary_offer",
        severity: "suggestion",
        category: "writing",
        message: `Votre présentation ne cite aucun terme de l'offre, alors que votre profil en justifie : ${missingInSummary.slice(0, 4).join(", ")}.`,
        action: "Adaptez la présentation pour ce CV, avec ceux qui comptent le plus pour vous.",
        section: "summary",
      });
  }
  const experience = paired.find((p) => p.kind === "experience")?.rendered;
  const bare = experience?.kind === "entries" ? experience.entries.filter((e) => e.bullets.every((b) => /^Outils : /.test(b))).map((e) => e.title) : [];
  if (bare.length > 0)
    findings.push({ rule: "entry_bare", severity: "warning", category: "writing", message: `Expérience sans mission décrite : ${quotes(bare)}.`, action: "Ajoutez une ou deux missions réelles dans votre profil, ou réaffichez celles qui sont masquées.", section: "experience" });

  const score = Math.max(0, 100 - findings.reduce((n, f) => n + PENALTY[f.severity], 0));
  return { score, findings };
}
