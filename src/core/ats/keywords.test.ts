import { describe, expect, it } from "vitest";
import type { CvRenderData, Experience, OfferReview, Requirement, Skill } from "../../lib/ipc";
import type { ProfileData } from "../profile/gaps";
import { auditKeywords } from "./keywords";
import { allFindings, buildReport } from "./report";

const stamp = { createdAt: "", updatedAt: "" };
const NOW = "2026-12";
const experience: Experience = {
  id: "x1", kind: "job", title: "Technicien support", organization: "Société fictive", contractType: null, startDate: "2022-01", endDate: "2023-06", isCurrent: false,
  location: null, tools: "Excel", items: [{ id: "i1", kind: "mission", text: "Suivi des incidents dans Splunk" }], ...stamp,
};
const skill = (name: string, evidence: Skill["evidence"]): Skill => ({ id: name, name, category: "it", declaredLevel: null, masteryStatus: "professional", usageContext: null, evidence, ...stamp });
const data: ProfileData = {
  profile: {
    firstName: "Camille", lastName: "Exemple", headline: null, currentStatus: null, field: null, careerObjective: null, careerSummary: null, soughtPositionTypes: null, mobility: null, availability: null, updatedAt: null,
    contacts: { email: null, phone: null, city: null, country: null, linkedin: null, github: null, portfolio: null, website: null },
  },
  education: [], experiences: [experience], skills: [skill("Docker", [])], certifications: [], projects: [], languages: [],
};
const req = (label: string, p: Partial<Requirement> = {}): Requirement => ({ category: "tool", label, importance: "mandatory", origin: "rule", quote: null, ...p });
const cv = (bullets: string[], summary = "Technicien support au contact des utilisateurs, attentif et rigoureux."): CvRenderData => ({
  lang: "fr", template: "ats_minimal", person: { name: "Camille Exemple", headline: null, contacts: [] },
  layout: { fontSize: 10.5, marginMm: 18, accent: "#1f4e79", maxPages: 2 },
  sections: [
    { kind: "text", title: "Présentation", text: summary },
    { kind: "entries", title: "Expériences", entries: [{ title: "Technicien support", org: null, place: null, period: "2022 – 2023", bullets }] },
  ],
});
const audit = (render: CvRenderData, reqs: Requirement[]) => auditKeywords(render, data, reqs, "Analyste SOC", NOW);
const state = (a: ReturnType<typeof audit>, term: string) => a?.terms.find((t) => t.term === term);

describe("mots-clés de l'offre", () => {
  it("suggère un terme absent seulement si le profil le prouve ; sinon c'est un manque réel", () => {
    const a = audit(cv(["Accueil téléphonique"]), [req("Splunk"), req("Docker"), req("Jira")]);
    expect(state(a, "Splunk")).toMatchObject({ state: "justified" });
    expect(state(a, "Splunk")?.proofs[0]).toContain("Technicien support");
    expect(state(a, "Docker")?.state).toBe("unproven");
    expect(state(a, "Jira")?.state).toBe("absent");
    expect(a).toMatchObject({ score: 0, reachable: 33 });
  });

  it("un terme écrit sans preuve compte comme écrit, mais il est signalé", () => {
    const a = audit(cv(["Tickets suivis dans Jira", "Incidents dans Splunk"]), [req("Jira"), req("Splunk")]);
    expect(state(a, "Splunk")).toMatchObject({ state: "present", reason: "" });
    expect(state(a, "Jira")?.state).toBe("present");
    expect(state(a, "Jira")?.reason).not.toBe("");
  });

  it("pondère par importance, sans doublon, et arrondit vers le bas", () => {
    const a = audit(cv(["Incidents dans Splunk"]), [req("Splunk", { importance: "complementary" }), req("Splunk"), req("Jira", { importance: "desired" }), req("Excel", { importance: "desired" })]);
    expect(a?.terms.map((t) => t.term).sort()).toEqual(["Excel", "Jira", "Splunk"]);
    expect(a?.score).toBe(42); // 3 / 7
    expect(a?.reachable).toBe(71); // 5 / 7
  });

  it("ne reconnaît pas un terme à l'intérieur d'un autre mot", () => {
    expect(state(audit(cv(["Travail sur Zorglubien"]), [req("Zorglub")]), "Zorglub")?.state).toBe("absent");
    expect(state(audit(cv(["Travail sur ZORGLUB."]), [req("Zorglub")]), "Zorglub")?.state).toBe("present");
  });

  it("missions, qualités et diplômes ne sont pas des mots-clés ; rien à comparer : pas de note", () => {
    expect(audit(cv(["Accueil"]), [req("Rigueur", { category: "quality" }), req("Master", { category: "degree" })])).toBeNull();
    expect(audit(cv(["Accueil"]), [])).toBeNull();
  });
});

describe("rapport complet", () => {
  const draft = { template: "ats_minimal" as const, sections: (["summary", "experience"] as const).map((kind) => ({ kind, title: kind === "summary" ? "Présentation" : "Expériences", included: true, pageBreakBefore: false, entries: [] })) };
  const review = { offer: { title: "Analyste SOC", reviewStale: true }, requirements: [req("Splunk")] } as unknown as OfferReview;

  it("trois notes séparées ; sans offre, les mots-clés ne sont pas évalués", () => {
    const r = buildReport({ draft, render: cv(["Accueil téléphonique"]), profile: data, review: null, now: NOW });
    expect(r.keywords).toBeNull();
    expect(r.offer).toBeNull();
    expect(r.writing.score).toBe(100);
    expect(r.structure.score).toBeLessThan(100);
  });

  it("présentation sans terme de l'offre : signalé seulement si le profil en prouve un", () => {
    const rules = (reqs: Requirement[], summary?: string) =>
      allFindings(buildReport({ draft, render: cv(["Accueil"], summary), profile: data, review: { ...review, requirements: reqs }, now: NOW })).map((f) => f.rule);
    expect(rules([req("Splunk")])).toContain("summary_offer");
    expect(rules([req("Jira")])).not.toContain("summary_offer");
    // Écrit ailleurs sur le CV mais déclaré sans preuve : jamais conseillé pour la présentation.
    const unproven = buildReport({ draft, render: cv(["Images Docker"]), profile: data, review: { ...review, requirements: [req("Docker"), req("Splunk")] }, now: NOW });
    expect(allFindings(unproven).find((f) => f.rule === "summary_offer")?.message).toMatch(/: Splunk\.$/);
    expect(rules([req("Splunk")], "Technicien support qui suit chaque jour des incidents dans Splunk.")).not.toContain("summary_offer");
  });

  it("garde l'offre et son état, et classe les remarques par gravité", () => {
    const r = buildReport({ draft, render: cv(["Mise à jour mise à jour, etc."]), profile: data, review, now: NOW });
    expect(r.offer).toEqual({ title: "Analyste SOC", stale: true });
    const order = allFindings(r).map((f) => ["blocking", "warning", "suggestion"].indexOf(f.severity));
    expect(order).toEqual([...order].sort());
  });
});
