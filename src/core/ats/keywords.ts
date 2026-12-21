/**
 * Mots-clés d'une offre dans un CV (L21, §7.2, D-037).
 *
 * Deux questions séparées : le terme est-il écrit sur le CV, et sinon, le
 * profil permet-il honnêtement de l'écrire ? Un terme que rien ne justifie est
 * un manque réel ; l'application ne suggère jamais de l'ajouter.
 */
import type { AtsKeyword, AtsReport, CvRenderData, Requirement } from "../../lib/ipc";
import { citesLiterally, languageOf, termMatcher, termsIn } from "../offers/analyze";
import { matchOffer } from "../offers/match";
import type { ProfileData } from "../profile/gaps";

type KeywordAudit = NonNullable<AtsReport["keywords"]>;

/** Mêmes coefficients que le score de compatibilité (D-034). */
const WEIGHT = { mandatory: 3, desired: 2, to_confirm: 2, complementary: 1 } as const;
const TERM_CATEGORIES = new Set<Requirement["category"]>(["skill", "tool", "technology", "certification"]);

/** Tout ce que le CV donne à lire, ligne par ligne. */
export function cvLines(render: CvRenderData): string[] {
  return [
    render.person.headline ?? "",
    ...render.sections.flatMap((s) => {
      switch (s.kind) {
        case "text":
          return [s.text];
        case "list":
          return s.items;
        case "entries":
          return s.entries.flatMap((e) => [e.title, e.org ?? "", ...e.bullets]);
      }
    }),
  ].filter((l) => l !== "");
}

const importance = (r: Requirement) => r.importance ?? "to_confirm";

/** `today` : « AAAA-MM ». `null` si l'offre ne contient aucun terme comparable. */
export function auditKeywords(render: CvRenderData, data: ProfileData, requirements: readonly Requirement[], offerTitle: string, today: string): KeywordAudit | null {
  const matcher = termMatcher(requirements);
  const wanted = new Map<string, { term: string; asked: Requirement }>();
  const skipped: string[] = [];
  const want = (term: string, r: Requirement, asked: Requirement) => {
    const known = wanted.get(term);
    if (!known || WEIGHT[importance(r)] > WEIGHT[importance(known.asked)]) wanted.set(term, { term, asked });
  };
  for (const r of requirements) {
    if (r.category === "language") {
      const name = languageOf(r.label);
      if (name) want(name, r, r);
      else skipped.push(r.label);
    } else if (TERM_CATEGORIES.has(r.category)) {
      const terms = termsIn(r.label, matcher);
      if (terms.length === 0) skipped.push(r.label);
      // Une exigence qui cite plusieurs termes est comparée terme par terme.
      for (const t of terms) want(t, r, { ...r, label: t });
    }
  }
  if (wanted.size === 0) return null;

  const lines = cvLines(render);
  const cited = new Set(lines.flatMap((l) => termsIn(l, matcher)));
  const languages = new Set(lines.map(languageOf));
  const list = [...wanted.values()];
  const results = new Map(matchOffer(data, list.map((w) => w.asked), offerTitle, today).results.map((r) => [r.requirement, r]));

  const terms = list
    .map(({ term, asked }): AtsKeyword => {
      const base = { term, importance: importance(asked) };
      const present = asked.category === "language" ? languages.has(term) : cited.has(term) || lines.some((l) => citesLiterally(l, term));
      const m = results.get(asked);
      const proven = m?.status === "direct" || m?.status === "partial";
      // Écrit sur le CV sans preuve dans le profil (texte propre à ce CV, compétence sans justificatif) : dit, jamais passé sous silence.
      if (present) return { ...base, state: "present", reason: proven ? "" : (m?.reason ?? ""), proofs: [] };
      const proofs = (m?.proofs ?? []).slice(0, 3).map((p) => `${p.label} (${p.detail})`);
      if (m && proven) return { ...base, state: "justified", reason: m.reason, proofs };
      if (m?.status === "to_confirm") return { ...base, state: "unproven", reason: m.reason, proofs };
      return { ...base, state: "absent", reason: m?.reason ?? "", proofs };
    })
    .sort((a, b) => WEIGHT[b.importance] - WEIGHT[a.importance]);

  const points = (keep: (t: AtsKeyword) => boolean) => terms.filter(keep).reduce((n, t) => n + WEIGHT[t.importance], 0);
  const total = points(() => true);
  const score = (n: number) => Math.floor((100 * n) / total);
  return {
    score: score(points((t) => t.state === "present")),
    reachable: score(points((t) => t.state === "present" || t.state === "justified")),
    terms,
    skipped: [...new Set(skipped)],
  };
}
