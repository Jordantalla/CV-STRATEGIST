/**
 * CV ciblé (L20, §4.6, D-036) : à partir d'un point de départ et du rapport de
 * correspondance, propose des changements que l'utilisateur accepte ou refuse.
 *
 * Principes, vérifiés par `targeted.test.ts` :
 * - une proposition ne change rien tant qu'elle n'est pas acceptée ;
 * - rien n'est ajouté sans preuve dans le profil, et aucun texte n'est rédigé ;
 * - un emploi ou une formation n'est jamais retiré : un trou dans le parcours
 *   tromperait le recruteur ;
 * - ce qui manque pour l'offre est dit, jamais comblé.
 */
import type { CvSectionKind, CvSourceType, CvTemplate } from "../../lib/ipc";
import { foldSame } from "../offers/analyze";
import type { MatchReport, MatchResult, MatchStatus, Proof } from "../offers/match";
import type { ProfileData } from "../profile/gaps";
import { LIMITS } from "../profile/validate";
import { addEntry, removeEntry, sameDraft, updateSection, usedSources } from "./draft";
import { defaultLayout } from "./layout";
import { setOwnText } from "./ownTexts";
import { isProjectExperience, SECTION_LABEL, sourceIndex, sourceKey, sourcesFor, type CvDraft, type DraftEntry, type DraftSection, type Source } from "./resolve";
import { templateInfo } from "./templates";

// --- Point de départ -----------------------------------------------------------------

/** Titres habituels des rubriques : identiques à `db::cv::DEFAULT_SECTIONS` côté Rust. */
const SECTION_TITLES: readonly [CvSectionKind, string][] = [
  ["summary", "Profil"],
  ["experience", "Expérience professionnelle"],
  ["education", "Formation"],
  ["projects", "Projets"],
  ["certifications", "Certifications"],
  ["skills", "Compétences"],
  ["languages", "Langues"],
];

/** Un CV qui reprend tout le profil, comme « Tout le profil » dans « Mes CV ». */
export function fullDraft(d: ProfileData, template: CvTemplate, title: string, targetId: string | null): CvDraft {
  const order = templateInfo(template).recommendedOrder ?? SECTION_TITLES.map(([k]) => k);
  return {
    title,
    targetId,
    template,
    layout: defaultLayout(template),
    texts: { headline: null, summary: null },
    contacts: ["email", "phone", "city", "linkedin"],
    sections: [...SECTION_TITLES]
      .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
      .map(([kind, sectionTitle]) => ({
        kind,
        title: sectionTitle,
        included: true,
        pageBreakBefore: false,
        entries: sourcesFor(kind, d)
          .slice(0, maxEntries(kind))
          .map((s) => ({ sourceType: s.type, sourceId: s.id, hiddenItems: [], itemTexts: [] })),
      })),
  };
}

const maxEntries = (kind: CvSectionKind) => (kind === "skills" || kind === "languages" ? 80 : 60);

// --- Propositions -----------------------------------------------------------------------

export const PROPOSAL_GROUPS = ["headline", "add", "order", "remove"] as const;
export type ProposalGroup = (typeof PROPOSAL_GROUPS)[number];

export interface Proposal {
  id: string;
  group: ProposalGroup;
  label: string;
  /** Pourquoi, avec les exigences concernées. */
  reason: string;
  /** Ce qu'il faut savoir avant d'accepter. */
  caution: string | null;
  apply: (d: CvDraft) => CvDraft;
}

export interface TargetedPlan {
  /** Dans l'ordre d'application. */
  proposals: Proposal[];
  /** Exigences absentes du profil : ce CV ne les montrera pas. */
  absent: string[];
  /** Compétences demandées, déclarées sans justificatif, qui ne sont pas sur ce CV. */
  unproven: string[];
}

const STATUS_WORD: Record<MatchStatus, string> = {
  direct: "directe",
  transferable: "transférable",
  partial: "partielle",
  absent: "absente",
  to_confirm: "à confirmer",
};
const WEIGHT = { mandatory: 3, desired: 2, to_confirm: 2, complementary: 1 } as const;

interface Link {
  /** Exigences que l'entrée prouve au moins en partie. */
  proven: MatchResult[];
  /** Citée comme indice, sans preuve suffisante. */
  mentioned: boolean;
  proof: Proof;
}

const key = (e: Pick<DraftEntry, "sourceType" | "sourceId">) => sourceKey(e.sourceType, e.sourceId);

function linksOf(report: MatchReport): Map<string, Link> {
  const links = new Map<string, Link>();
  for (const r of report.results)
    for (const p of r.proofs) {
      const k = sourceKey(p.rubric as CvSourceType, p.entityId);
      const link = links.get(k) ?? { proven: [], mentioned: false, proof: p };
      links.set(k, link);
      if (r.status === "to_confirm") link.mentioned = true;
      else link.proven.push(r);
    }
  return links;
}

const labels = (list: readonly string[], max = 4) => {
  const all = [...new Set(list)];
  return all.length > max ? `${all.slice(0, max).join(", ")} et ${all.length - max} autre${all.length - max > 1 ? "s" : ""}` : all.join(", ");
};
const answers = (rs: readonly MatchResult[]) => `Répond à : ${labels(rs.map((r) => `${r.requirement.label} (${STATUS_WORD[r.status]})`))}.`;
const weight = (l: Link | undefined) => (l?.proven ?? []).reduce((n, r) => n + WEIGHT[r.requirement.importance ?? "to_confirm"], 0);

const sectionOf = (type: CvSourceType, id: string, d: ProfileData): CvSectionKind => {
  switch (type) {
    case "experience": {
      const e = d.experiences.find((x) => x.id === id);
      return e && isProjectExperience(e) ? "projects" : "experience";
    }
    case "project":
      return "projects";
    case "certification":
      return "certifications";
    case "skill":
      return "skills";
    case "language":
      return "languages";
    case "education":
      return "education";
  }
};

/** Tri stable d'une rubrique ; plus petit rang d'abord, les absents du tableau à la fin. */
function sortEntries(d: CvDraft, kind: CvSectionKind, order: readonly string[]): CvDraft {
  const rank = (e: DraftEntry) => (order.includes(key(e)) ? order.indexOf(key(e)) : order.length);
  return { ...d, sections: d.sections.map((s) => (s.kind === kind ? { ...s, entries: [...s.entries].sort((a, b) => rank(a) - rank(b)) } : s)) };
}

/** Date de fin puis de début, pour ranger du plus récent au plus ancien ; `null` si une date manque. */
function recency(e: DraftEntry, d: ProfileData): string | null {
  const month = (iso: string) => (iso.length === 4 ? `${iso}-00` : iso);
  if (e.sourceType === "experience") {
    const x = d.experiences.find((y) => y.id === e.sourceId);
    if (!x?.startDate || !(x.isCurrent || x.endDate)) return null;
    return `${x.isCurrent ? "9999-99" : month(x.endDate ?? "")} ${month(x.startDate)}`;
  }
  const x = d.education.find((y) => y.id === e.sourceId);
  const end = x?.status === "in_progress" ? "9999-99" : x?.endDate ? month(x.endDate) : null;
  return x && end ? `${end} ${month(x.startDate ?? "0000")}` : null;
}

// --- Intitulé ------------------------------------------------------------------------------

const GENDER = /\s*[([]?\s*\b[hfmx]\s*\/\s*[hfmx](?:\s*\/\s*[hfmxnd]+)?\b\s*[)\]]?/gi;
const SENIORITY = /\b(senior|confirmee?|experimentee?|experte?|lead|manager|responsable|chef(?:fe)?|direct(?:eur|rice)|head|principale?|rssi|ciso)\b/g;

/** « Analyste GRC H/F - » → « Analyste GRC ». */
export const cleanOfferTitle = (title: string) =>
  title
    .replace(GENDER, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—|,:/]+|[\s\-–—|,:/]+$/g, "");

function headline(base: CvDraft, d: ProfileData, offerTitle: string): Proposal | null {
  const title = cleanOfferTitle(offerTitle);
  const current = base.texts.headline?.text ?? d.profile.headline ?? "";
  if (title === "" || title.length > LIMITS.headline || foldSame(title) === foldSame(current)) return null;
  // Un niveau de responsabilité n'est repris que s'il figure déjà dans le parcours.
  const held = d.experiences.filter((e) => !isProjectExperience(e));
  const known = foldSame([d.profile.headline ?? "", ...held.map((e) => e.title)].join(" "));
  const levels = foldSame(title).match(SENIORITY) ?? [];
  if (levels.some((w) => !known.includes(w))) return null;
  const same = held.find((e) => foldSame(e.title) === foldSame(title));
  return {
    id: "headline",
    group: "headline",
    label: `Afficher « ${title} » sous votre nom`,
    reason: `C'est le poste visé, repris de l'offre. ${current ? `Aujourd'hui : « ${current} ».` : "Aucun intitulé aujourd'hui."}`,
    caution: same
      ? null
      : "Aucune de vos expériences ne porte ce titre. Un recruteur peut le lire comme un poste occupé : acceptez-le seulement s'il décrit honnêtement votre métier.",
    apply: (x) => setOwnText(x, "headline", { text: title, base: d.profile.headline ?? "" }),
  };
}

// --- Plan --------------------------------------------------------------------------------------

/** `offerText` : pour ne pas proposer de retirer une compétence que l'offre cite sans l'exiger. */
export function planTargetedCv(base: CvDraft, d: ProfileData, report: MatchReport, offer: { title: string; text: string }): TargetedPlan {
  const index = sourceIndex(d);
  const links = linksOf(report);
  const used = usedSources(base);
  const label = (e: Pick<DraftEntry, "sourceType" | "sourceId">) => index.get(key(e))?.label ?? "";

  const add: Proposal[] = [];
  for (const [k, link] of links) {
    const source = index.get(k);
    if (!source || link.proven.length === 0 || used.has(k)) continue;
    const kind = sectionOf(source.type, source.id, d);
    if ((base.sections.find((s) => s.kind === kind)?.entries.length ?? 0) >= maxEntries(kind)) continue;
    const partialSkill = source.type === "skill" && link.proven.every((r) => r.status === "partial");
    add.push({
      id: `add:${k}`,
      group: "add",
      label: `Ajouter « ${source.label} » dans ${SECTION_LABEL[kind]}`,
      reason: `${link.proof.detail}. ${answers(link.proven)}`,
      caution: partialSkill ? "Le CV affichera son nom, sans préciser que votre maîtrise est partielle." : null,
      apply: (x) => addEntry(updateSection(x, kind, { included: true }), kind, source),
    });
  }
  for (const s of base.sections) {
    const linked = s.entries.filter((e) => (links.get(key(e))?.proven.length ?? 0) > 0);
    if (!s.included && linked.length > 0)
      add.push({
        id: `show:${s.kind}`,
        group: "add",
        label: `Afficher la rubrique ${SECTION_LABEL[s.kind]}`,
        reason: `Elle est masquée, alors que ${labels(linked.map((e) => `« ${label(e)} »`))} répond${linked.length > 1 ? "ent" : ""} à l'offre.`,
        caution: null,
        apply: (x) => updateSection(x, s.kind, { included: true }),
      });
    for (const e of s.entries) add.push(...hiddenItemProposals(s, e, index.get(key(e)), report));
  }

  const remove: Proposal[] = [];
  const cited = foldSame(offer.text);
  for (const kind of ["projects", "certifications", "skills"] as const) {
    const s = base.sections.find((x) => x.kind === kind);
    // Rien de reconnu dans la rubrique : la règle ne sait pas trier, elle se tait.
    if (!s?.included || !s.entries.some((e) => (links.get(key(e))?.proven.length ?? 0) > 0)) continue;
    for (const e of s.entries) {
      const name = label(e);
      if (!name || links.has(key(e)) || (kind !== "projects" && mentions(cited, name))) continue;
      remove.push({
        id: `remove:${key(e)}`,
        group: "remove",
        label: `Retirer « ${name} » de ${SECTION_LABEL[kind]}`,
        reason: "Aucun lien reconnu avec les exigences vérifiées. Le retrait ne vaut que pour ce CV : votre profil ne change pas.",
        caution: null,
        apply: (x) => {
          const at = x.sections.find((y) => y.kind === kind)?.entries.findIndex((y) => key(y) === key(e)) ?? -1;
          return at < 0 ? x : removeEntry(x, kind, at);
        },
      });
    }
  }

  const withAdds = add.reduce((x, p) => p.apply(x), base);
  const order = [...entryOrders(withAdds, d, links, label), ...sectionOrder(withAdds, links, add.length > 0)].filter((p) => !sameDraft(p.apply(withAdds), withAdds));
  const title = headline(base, d, offer.title);

  return {
    proposals: [...(title ? [title] : []), ...add, ...order, ...remove],
    absent: report.results.filter((r) => r.status === "absent").map((r) => r.requirement.label),
    unproven: [
      ...new Set(
        [...links].flatMap(([k, l]) => (l.proof.rubric === "skill" && l.proven.length === 0 && !used.has(k) ? [l.proof.label] : [])),
      ),
    ],
  };
}

/** Le nom figure tel quel dans le texte, pas à l'intérieur d'un autre mot. */
function mentions(foldedText: string, name: string): boolean {
  const n = foldSame(name).trim();
  const isWord = (c: string | undefined) => c !== undefined && /[a-z0-9]/.test(c);
  for (let i = foldedText.indexOf(n); n !== "" && i >= 0; i = foldedText.indexOf(n, i + 1)) if (!isWord(foldedText[i - 1]) && !isWord(foldedText[i + n.length])) return true;
  return false;
}

/** Éléments masqués d'une expérience qui citent justement une exigence. */
function hiddenItemProposals(s: DraftSection, e: DraftEntry, source: Source | undefined, report: MatchReport): Proposal[] {
  if (!source || e.hiddenItems.length === 0) return [];
  return source.items.flatMap((item) => {
    if (!e.hiddenItems.includes(item.id)) return [];
    const rs = report.results.filter((r) => r.status !== "to_confirm" && r.proofs.some((p) => p.entityId === e.sourceId && p.excerpt === item.text));
    if (rs.length === 0) return [];
    const show = (x: DraftEntry) => (key(x) === key(e) ? { ...x, hiddenItems: x.hiddenItems.filter((h) => h !== item.id) } : x);
    return [
      {
        id: `item:${item.id}`,
        group: "add" as const,
        label: `Afficher « ${item.text} » dans « ${source.label} »`,
        reason: `Élément masqué sur le CV de départ. ${answers(rs)}`,
        caution: null,
        apply: (x: CvDraft) => ({ ...x, sections: x.sections.map((y) => (y.kind === s.kind ? { ...y, entries: y.entries.map(show) } : y)) }),
      },
    ];
  });
}

function entryOrders(d: CvDraft, data: ProfileData, links: Map<string, Link>, label: (e: DraftEntry) => string): Proposal[] {
  return d.sections.flatMap((s): Proposal[] => {
    if (!s.included || s.entries.length < 2) return [];
    const common = { id: `order:${s.kind}`, group: "order" as const, caution: null };
    if (s.kind === "experience" || s.kind === "education") {
      const dated = s.entries.map((e) => ({ e, at: recency(e, data) }));
      if (dated.some((x) => x.at === null)) return [];
      const order = dated.sort((a, b) => (a.at === b.at ? 0 : (a.at ?? "") < (b.at ?? "") ? 1 : -1)).map((x) => key(x.e));
      return [
        {
          ...common,
          label: `Ranger ${SECTION_LABEL[s.kind]} de la plus récente à la plus ancienne`,
          reason: "Ordre attendu par les recruteurs. Il n'est pas modifié selon l'offre : le parcours doit rester lisible dans le temps.",
          apply: (x) => sortEntries(x, s.kind, order),
        },
      ];
    }
    const ranked = s.entries.map((e) => ({ e, w: weight(links.get(key(e))) })).sort((a, b) => b.w - a.w);
    const first = ranked.filter((x) => x.w > 0);
    if (first.length === 0) return [];
    const order = ranked.map((x) => key(x.e));
    return [
      {
        ...common,
        label: `Placer en tête de ${SECTION_LABEL[s.kind]} : ${labels(first.map((x) => label(x.e)))}`,
        reason: `Répond${first.length > 1 ? "ent" : ""} à des exigences de l'offre, les obligatoires comptant davantage. Le reste suit, dans l'ordre actuel.`,
        apply: (x) => sortEntries(x, s.kind, order),
      },
    ];
  });
}

/** Rubriques qui répondent au plus d'exigences d'abord ; la présentation reste en tête. */
function sectionOrder(d: CvDraft, links: Map<string, Link>, countsAdds: boolean): Proposal[] {
  const count = (s: DraftSection) => new Set(s.entries.flatMap((e) => (links.get(key(e))?.proven ?? []).map((r) => r.requirement.label))).size;
  const ranked = d.sections.map((s) => ({ kind: s.kind, n: s.kind === "summary" ? Infinity : s.included ? count(s) : 0 })).sort((a, b) => (a.n === b.n ? 0 : b.n - a.n));
  const useful = ranked.filter((x) => x.kind !== "summary" && x.n > 0);
  if (useful.length === 0) return [];
  const order = ranked.map((x) => x.kind);
  return [
    {
      id: "sections",
      group: "order",
      label: `Ordre des rubriques : ${useful.map((x) => SECTION_LABEL[x.kind]).join(", ")} d'abord`,
      reason: `Exigences couvertes par rubrique${countsAdds ? ", ajouts proposés compris" : ""} : ${useful.map((x) => `${SECTION_LABEL[x.kind]} ${x.n}`).join(", ")}.`,
      caution: null,
      apply: (x) => ({ ...x, sections: [...x.sections].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)) }),
    },
  ];
}

/** Applique les propositions acceptées, et elles seules. */
export const applyProposals = (base: CvDraft, proposals: readonly Proposal[], accepted: (id: string) => boolean): CvDraft =>
  proposals.reduce((d, p) => (accepted(p.id) ? p.apply(d) : d), base);

// --- Comparaison ----------------------------------------------------------------------------------

export interface Outline {
  headline: string | null;
  sections: { kind: CvSectionKind; label: string; entries: { key: string; label: string }[] }[];
}

/** Ce qu'un brouillon affiche, en résumé : intitulé, rubriques et entrées dans l'ordre. */
export function outline(d: CvDraft, data: ProfileData): Outline {
  const index = sourceIndex(data);
  return {
    headline: d.texts.headline?.text ?? data.profile.headline,
    sections: d.sections
      .filter((s) => s.included && (s.kind === "summary" ? Boolean(d.texts.summary ?? data.profile.careerSummary) : s.entries.length > 0))
      .map((s) => ({
        kind: s.kind,
        label: SECTION_LABEL[s.kind],
        entries: s.entries.flatMap((e) => {
          const source = index.get(key(e));
          if (!source) return [];
          const hidden = e.hiddenItems.length;
          return [{ key: key(e), label: hidden > 0 ? `${source.label} (${source.items.length - hidden} éléments sur ${source.items.length})` : source.label }];
        }),
      })),
  };
}
