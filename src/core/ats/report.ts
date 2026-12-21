/** Rapport ATS complet (L21, §7.5) : trois scores séparés, jamais additionnés. */
import type { AtsReport, OfferReview } from "../../lib/ipc";
import { termMatcher, termsIn } from "../offers/analyze";
import type { ProfileData } from "../profile/gaps";
import { auditKeywords } from "./keywords";
import { auditCv, type AuditInput, type Severity } from "./structure";
import { auditWriting } from "./writing";

const ORDER: Record<Severity, number> = { blocking: 0, warning: 1, suggestion: 2 };

export function buildReport(input: AuditInput & { profile: ProfileData; review: OfferReview | null; now: string }): AtsReport {
  const { draft, render, profile, review, now } = input;
  const keywords = review ? auditKeywords(render, profile, review.requirements, review.offer.title, now) : null;

  // Termes de l'offre que le profil prouve (un terme écrit sans preuve n'en est pas), absents de la présentation.
  const provable = keywords?.terms.filter((t) => (t.state === "present" && t.reason === "") || t.state === "justified").map((t) => t.term) ?? [];
  const summary = render.sections.find((s) => s.kind === "text")?.text ?? "";
  const inSummary = new Set(termsIn(summary, termMatcher(review?.requirements ?? [])));
  const missingInSummary = provable.some((t) => inSummary.has(t)) ? [] : provable;

  return {
    structure: auditCv({ ...input, now }),
    keywords,
    writing: auditWriting(draft, render, missingInSummary),
    offer: review ? { title: review.offer.title, stale: review.offer.reviewStale } : null,
  };
}

/** Remarques de structure et de rédaction, les plus graves d'abord. */
export const allFindings = (r: AtsReport) => [...r.structure.findings, ...r.writing.findings].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
