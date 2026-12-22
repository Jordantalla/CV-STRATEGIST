import { describe, expect, it } from "vitest";
import type { Application, CvListItem, JobOffer, Requirement } from "../../lib/ipc";
import type { MatchResult } from "../offers/match";
import { buildDashboard, type DashboardInput } from "./dashboard";

const offer = (id: string, o: Partial<JobOffer> = {}): JobOffer => ({
  id,
  title: `Offre ${id}`,
  company: null,
  location: null,
  contractType: null,
  experienceLevel: null,
  targetId: null,
  source: "text",
  text: "Texte fictif",
  reviewedAt: "2026-12-20T10:00:00Z",
  reviewStale: false,
  requirementCount: 1,
  mandatoryCount: 0,
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-01T10:00:00Z",
  ...o,
});
const req = (label: string, importance: Requirement["importance"] = "mandatory", category: Requirement["category"] = "tool"): Requirement => ({
  category,
  label,
  importance,
  origin: "rule",
  quote: null,
});
const absent = (r: Requirement): MatchResult => ({ requirement: r, status: "absent", reason: "", proofs: [], advice: null });
const app = (a: Partial<Application>): Application => ({
  id: "a",
  company: "Société fictive",
  position: "Analyste",
  location: null,
  contractType: null,
  offerUrl: null,
  appliedOn: null,
  offerId: null,
  cvVersionId: null,
  cvLabel: null,
  cvId: null,
  coverLetter: null,
  status: "to_prepare",
  notes: null,
  followUpOn: null,
  nextAction: null,
  history: [],
  createdAt: "",
  updatedAt: "",
  ...a,
});
const cv = (id: string, updatedAt: string): CvListItem => ({
  id,
  title: `CV ${id}`,
  targetId: null,
  targetTitle: null,
  offerId: null,
  offerTitle: null,
  template: "ats_minimal",
  language: "fr",
  createdAt: updatedAt,
  updatedAt,
});
const input = (i: Partial<DashboardInput>): DashboardInput => ({ cvs: [], audits: [], applications: [], offers: [], reviewed: [], profileGaps: 0, day: "2026-12-22", ...i });

describe("tableau de bord", () => {
  it("vide : zéros, aucune alerte, aucune liste", () => {
    const d = buildDashboard(input({}));
    expect(d.counts).toEqual({ cvs: 0, applications: 0, active: 0, interviews: 0, due: 0 });
    expect([d.alerts, d.frequent, d.toDevelop, d.recentCvs, d.recentOffers]).toEqual([[], [], [], [], []]);
  });

  it("candidatures : en cours, entretiens d'après l'historique, relances dues", () => {
    const d = buildDashboard(
      input({
        applications: [
          app({ id: "1", status: "sent", followUpOn: "2026-12-01", cvLabel: "CV — v1" }),
          app({ id: "2", status: "rejected", history: [{ status: "interview", at: "x" }], cvLabel: "CV — v1" }),
          app({ id: "3", status: "interview", history: [{ status: "interview", at: "x" }], cvLabel: "CV — v1" }),
          app({ id: "4", status: "to_prepare", followUpOn: "2026-12-01" }),
        ],
      }),
    );
    expect(d.counts).toEqual({ cvs: 0, applications: 4, active: 2, interviews: 2, due: 2 });
    expect(d.alerts).toEqual([]);
  });

  it("alertes : profil, offres à vérifier, CV à corriger, candidature envoyée sans CV noté", () => {
    const d = buildDashboard(
      input({
        profileGaps: 3,
        offers: [offer("o1", { reviewedAt: null }), offer("o2", { reviewStale: true }), offer("o3")],
        audits: [
          { cv: { id: "c1", title: "CV c1" }, audit: { findings: [{ severity: "blocking" }, { severity: "warning" }, { severity: "suggestion" }] as never }, layout: null },
          { cv: { id: "c2", title: "CV c2" }, audit: { findings: [{ severity: "suggestion" }] as never }, layout: { pages: 1, maxPages: 1, issues: 0 } },
          // Mise en page seule : 3 pages pour 2 permises.
          { cv: { id: "c3", title: "CV c3" }, audit: { findings: [] }, layout: { pages: 3, maxPages: 2, issues: 1 } },
        ],
        applications: [app({ id: "s", status: "waiting" }), app({ id: "p", status: "to_send" })],
      }),
    );
    expect(d.alerts).toEqual([
      { kind: "profile", count: 3 },
      { kind: "offer_to_review", offer: { id: "o1", title: "Offre o1" }, stale: false },
      { kind: "offer_to_review", offer: { id: "o2", title: "Offre o2" }, stale: true },
      { kind: "cv", cv: { id: "c1", title: "CV c1" }, blocking: 1, warnings: 1, layout: 0 },
      { kind: "cv", cv: { id: "c3", title: "CV c3" }, blocking: 0, warnings: 0, layout: 1 },
      { kind: "sent_without_cv", application: { id: "s", position: "Analyste", company: "Société fictive" } },
    ]);
  });

  it("compétences demandées par au moins deux offres ; à développer : absentes et importantes seulement", () => {
    const o1 = offer("o1");
    const o2 = offer("o2");
    const splunk = req("Splunk");
    const d = buildDashboard(
      input({
        offers: [o1, o2],
        reviewed: [
          { offer: o1, requirements: [splunk, req("Python", "desired"), req("Rigueur", "mandatory", "quality"), req("splunk ")], match: { results: [absent(splunk), absent(req("Anglais", "complementary"))] } },
          { offer: o2, requirements: [req("SPLUNK", "desired"), req("Python", "mandatory"), req("ISO 27001")], match: { results: [absent(req("splunk"))] } },
        ],
      }),
    );
    expect(d.frequent).toEqual([
      { label: "Python", offers: 2, mandatory: 1 },
      { label: "Splunk", offers: 2, mandatory: 1 },
    ]);
    expect(d.toDevelop).toEqual([{ label: "Splunk", offers: 2, mandatory: 2 }]);
  });

  it("derniers CV modifiés et dernières offres vérifiées, cinq au plus", () => {
    const cvs = ["01", "05", "03", "02", "06", "04"].map((d) => cv(d, `2026-12-${d}T10:00:00Z`));
    const offers = [offer("a", { reviewedAt: "2026-12-02T00:00:00Z" }), offer("b", { reviewedAt: null }), offer("c", { reviewedAt: "2026-12-09T00:00:00Z" })];
    const d = buildDashboard(input({ cvs, offers }));
    expect(d.recentCvs.map((c) => c.id)).toEqual(["06", "05", "04", "03", "02"]);
    expect(d.recentOffers.map((o) => o.id)).toEqual(["c", "a"]);
  });
});
