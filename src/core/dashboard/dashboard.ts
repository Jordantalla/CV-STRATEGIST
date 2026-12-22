/**
 * Tableau de bord (§9, L26) : uniquement des chiffres et des listes tirés des
 * données, chacun relié à l'écran qui l'explique. Rien n'est estimé ni décoratif.
 */
import type { Application, ApplicationStatus, CvListItem, JobOffer, Requirement, RequirementCategory } from "../../lib/ipc";
import { ACTIVE_STATUSES, inGroup } from "../applications/applications";
import type { AtsAudit } from "../ats/structure";
import type { MatchReport } from "../offers/match";

/** Envoyée et pas encore close (D-040). */
export const ACTIVE = ACTIVE_STATUSES;
/** Statuts où un CV a forcément été envoyé. */
const AFTER_SENDING: ReadonlySet<ApplicationStatus> = new Set(["sent", "waiting", "interview", "technical_test", "rejected", "offer_received"]);
/** Exigences comptées comme « compétences » : pas les missions, qualités, diplômes ni années d'expérience. */
const SKILL_CATEGORIES: ReadonlySet<RequirementCategory> = new Set(["skill", "tool", "technology", "certification", "language"]);
const LIST_SIZE = 5;
const TERMS_SIZE = 10;

export interface CvAudit {
  cv: Pick<CvListItem, "id" | "title">;
  audit: Pick<AtsAudit, "findings">;
  /** Mise en page compilée (L33) ; `null` si elle n'a pas pu l'être : le reste du contrôle vaut quand même. */
  layout: { pages: number; maxPages: number; issues: number } | null;
}

export type RecentCv = CvListItem & { layout: CvAudit["layout"] };

export interface ReviewedOffer {
  offer: JobOffer;
  requirements: readonly Requirement[];
  /** Correspondance avec le profil actuel. */
  match: Pick<MatchReport, "results">;
}

export interface DashboardInput {
  cvs: readonly CvListItem[];
  audits: readonly CvAudit[];
  applications: readonly Application[];
  offers: readonly JobOffer[];
  /** Offres vérifiées dont le texte n'a pas changé depuis. */
  reviewed: readonly ReviewedOffer[];
  profileGaps: number;
  day: string;
}

export type Alert =
  | { kind: "profile"; count: number }
  | { kind: "offer_to_review"; offer: Pick<JobOffer, "id" | "title">; stale: boolean }
  | { kind: "cv"; cv: CvAudit["cv"]; blocking: number; warnings: number; layout: number }
  | { kind: "sent_without_cv"; application: Pick<Application, "id" | "position" | "company"> };

export interface Term {
  label: string;
  /** Nombre d'offres vérifiées qui la demandent. */
  offers: number;
  /** Dont celles qui la demandent comme obligatoire. */
  mandatory: number;
}

export interface Dashboard {
  counts: { cvs: number; applications: number; active: number; interviews: number; due: number };
  recentCvs: RecentCv[];
  recentOffers: JobOffer[];
  alerts: Alert[];
  /** Compétences demandées par au moins deux offres. */
  frequent: Term[];
  /** Exigences obligatoires ou souhaitées que le profil ne montre pas du tout. */
  toDevelop: Term[];
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr").replace(/\s+/g, " ").trim();
const byDateDesc = <T>(date: (x: T) => string) => (a: T, b: T) => date(b).localeCompare(date(a));

/** Une offre compte une seule fois par terme ; le libellé gardé est le premier rencontré. */
function tally(entries: Iterable<{ offerId: string; label: string; mandatory: boolean }>): Term[] {
  const terms = new Map<string, Term & { seen: Set<string> }>();
  for (const e of entries) {
    const key = fold(e.label);
    const t = terms.get(key) ?? { label: e.label.trim(), offers: 0, mandatory: 0, seen: new Set<string>() };
    if (!t.seen.has(e.offerId)) {
      t.seen.add(e.offerId);
      t.offers += 1;
      if (e.mandatory) t.mandatory += 1;
    }
    terms.set(key, t);
  }
  return [...terms.values()]
    .map(({ label, offers, mandatory }) => ({ label, offers, mandatory }))
    .sort((a, b) => b.offers - a.offers || b.mandatory - a.mandatory || a.label.localeCompare(b.label, "fr"));
}

export function buildDashboard(input: DashboardInput): Dashboard {
  const { applications: apps } = input;
  const alerts: Alert[] = [];
  if (input.profileGaps > 0) alerts.push({ kind: "profile", count: input.profileGaps });
  for (const o of input.offers) {
    if (o.reviewedAt === null || o.reviewStale) alerts.push({ kind: "offer_to_review", offer: { id: o.id, title: o.title }, stale: o.reviewStale });
  }
  for (const { cv, audit, layout } of input.audits) {
    const blocking = audit.findings.filter((f) => f.severity === "blocking").length;
    const warnings = audit.findings.filter((f) => f.severity === "warning").length;
    const layoutIssues = layout?.issues ?? 0;
    if (blocking + warnings + layoutIssues > 0) alerts.push({ kind: "cv", cv, blocking, warnings, layout: layoutIssues });
  }
  for (const a of apps) {
    if (AFTER_SENDING.has(a.status) && a.cvVersionId === null && a.cvLabel === null)
      alerts.push({ kind: "sent_without_cv", application: { id: a.id, position: a.position, company: a.company } });
  }

  const frequent = tally(
    input.reviewed.flatMap(({ offer, requirements }) =>
      requirements
        .filter((r) => SKILL_CATEGORIES.has(r.category) && r.importance !== null)
        .map((r) => ({ offerId: offer.id, label: r.label, mandatory: r.importance === "mandatory" })),
    ),
  ).filter((t) => t.offers >= 2);

  const toDevelop = tally(
    input.reviewed.flatMap(({ offer, match }) =>
      match.results
        .filter((m) => m.status === "absent" && (m.requirement.importance === "mandatory" || m.requirement.importance === "desired"))
        .map((m) => ({ offerId: offer.id, label: m.requirement.label, mandatory: m.requirement.importance === "mandatory" })),
    ),
  );

  return {
    counts: {
      cvs: input.cvs.length,
      applications: apps.length,
      active: inGroup(apps, "active", input.day).length,
      interviews: inGroup(apps, "interviews", input.day).length,
      due: inGroup(apps, "due", input.day).length,
    },
    recentCvs: [...input.cvs]
      .sort(byDateDesc((c) => c.updatedAt))
      .slice(0, LIST_SIZE)
      .map((c) => ({ ...c, layout: input.audits.find((a) => a.cv.id === c.id)?.layout ?? null })),
    recentOffers: input.offers
      .filter((o) => o.reviewedAt !== null)
      .sort(byDateDesc((o) => o.reviewedAt ?? ""))
      .slice(0, LIST_SIZE),
    alerts,
    frequent: frequent.slice(0, TERMS_SIZE),
    toDevelop: toDevelop.slice(0, TERMS_SIZE),
  };
}
