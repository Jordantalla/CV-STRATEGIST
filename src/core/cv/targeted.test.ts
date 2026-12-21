import { describe, expect, it } from "vitest";
import type { Certification, Education, Experience, Project, Requirement, Skill } from "../../lib/ipc";
import { matchOffer } from "../offers/match";
import type { ProfileData } from "../profile/gaps";
import { sameDraft } from "./draft";
import type { CvDraft } from "./resolve";
import { applyProposals, cleanOfferTitle, fullDraft, outline, planTargetedCv } from "./targeted";

const stamp = { createdAt: "", updatedAt: "" };
const exp = (p: Partial<Experience>): Experience => ({
  id: "x1", kind: "job", title: "Technicien support", organization: "Société fictive", contractType: null, startDate: "2022-01", endDate: "2023-06", isCurrent: false,
  location: null, tools: null, items: [], ...stamp, ...p,
});
const skill = (name: string, p: Partial<Skill> = {}): Skill => ({
  id: `s-${name}`, name, category: "it", declaredLevel: null, masteryStatus: "professional", usageContext: null, evidence: [{ sourceType: "experience", sourceId: "x1" }], ...stamp, ...p,
});
const project = (id: string, technologies: string | null): Project => ({
  id, name: `Projet ${id}`, kind: "personal", status: "completed", goal: null, context: null, description: null, technologies, contributions: null, results: null, repoUrl: null, demoUrl: null, ...stamp,
});
const cert = (name: string, status: Certification["status"]): Certification => ({
  id: `c-${name}`, name, issuer: null, date: null, duration: null, credentialId: null, verificationUrl: null, status, ...stamp,
});
const master: Education = { id: "e1", institution: "École fictive", degree: "Master", specialty: "Cybersécurité", startDate: "2023", endDate: "2025", location: null, description: null, status: "obtained", ...stamp };

const data: ProfileData = {
  profile: {
    firstName: "Camille", lastName: "Exemple", headline: "Technicien support", currentStatus: null, field: null, careerObjective: null, careerSummary: "Présentation.",
    soughtPositionTypes: null, mobility: null, availability: null, updatedAt: null,
    contacts: { email: null, phone: null, city: null, country: null, linkedin: null, github: null, portfolio: null, website: null },
  },
  education: [master],
  experiences: [
    exp({ items: [{ id: "i1", kind: "mission", text: "Suivi des incidents dans Splunk" }, { id: "i2", kind: "mission", text: "Accueil téléphonique" }] }),
    exp({ id: "x2", title: "Vendeur", startDate: "2024-01", endDate: null, isCurrent: true }),
  ],
  skills: [skill("Photographie"), skill("Excel"), skill("Python", { masteryStatus: "learning" }), skill("Docker", { evidence: [] })],
  certifications: [cert("ISO 27001 Lead Auditor", "planned")],
  projects: [project("p1", null), project("p2", "Power BI")],
  languages: [],
};
const req = (label: string, p: Partial<Requirement> = {}): Requirement => ({ category: "tool", label, importance: "mandatory", origin: "rule", quote: null, ...p });
const requirements = [req("Excel"), req("Splunk"), req("Power BI", { importance: "desired" }), req("Python", { category: "technology" }), req("Docker"), req("ISO 27001 Lead Auditor", { category: "certification" })];

const offer = { title: "Analyste SOC (H/F)", text: "Texte fictif." };
const plan = (base: CvDraft, o = offer, d = data) => planTargetedCv(base, d, matchOffer(d, requirements, o.title, "2026-12"), o);
const full = fullDraft(data, "ats_minimal", "CV", null);
const empty: CvDraft = { ...full, sections: full.sections.map((s) => ({ ...s, entries: [] })) };
const ids = (p: ReturnType<typeof plan>) => p.proposals.map((x) => x.id);
const entries = (d: CvDraft, kind: string) => d.sections.find((s) => s.kind === kind)?.entries.map((e) => e.sourceId);

describe("CV ciblé : propositions", () => {
  it("rien ne change sans accord, et le point de départ n'est jamais modifié", () => {
    const before = JSON.stringify(full);
    const p = plan(full);
    expect(p.proposals.length).toBeGreaterThan(3);
    expect(p.proposals.every((x) => x.reason.length > 10)).toBe(true);
    expect(applyProposals(full, p.proposals, () => false)).toEqual(full);
    applyProposals(full, p.proposals, () => true);
    expect(JSON.stringify(full)).toBe(before);
    // Chaque proposition change réellement quelque chose.
    for (const x of p.proposals) expect(sameDraft(x.apply(full), full), x.id).toBe(false);
  });

  it("n'ajoute que ce que le profil prouve : ni compétence sans justificatif, ni certification prévue", () => {
    const p = plan(empty);
    expect(ids(p).filter((x) => x.startsWith("add:")).sort()).toEqual(["add:experience:x1", "add:project:p2", "add:skill:s-Excel", "add:skill:s-Python"]);
    expect(p.unproven).toEqual(["Docker"]);
    expect(p.absent).toEqual(["ISO 27001 Lead Auditor"]);
    // Projet et compétence partielle : dits tels quels.
    expect(p.proposals.find((x) => x.id === "add:project:p2")).toMatchObject({ label: "Ajouter « Projet p2 » dans Projets", reason: "Projet personnel. Répond à : Power BI (directe)." });
    expect(p.proposals.find((x) => x.id === "add:skill:s-Python")?.caution).toContain("partielle");
    const d = applyProposals(empty, p.proposals, (id) => id === "add:project:p2");
    expect(entries(d, "projects")).toEqual(["p2"]);
    expect(entries(d, "experience")).toEqual([]);
  });

  it("ne propose jamais de retirer un emploi, une formation, ni ce que l'offre cite", () => {
    const removed = (p: ReturnType<typeof plan>) => ids(p).filter((x) => x.startsWith("remove:"));
    expect(removed(plan(full))).toEqual(["remove:project:p1", "remove:skill:s-Photographie"]);
    expect(removed(plan(full, { ...offer, text: "Goût pour la photographie." }))).toEqual(["remove:project:p1"]);
    // Aucune entrée reconnue dans la rubrique : la règle se tait.
    const none = { ...data, projects: [project("p1", null)] };
    expect(removed(plan(fullDraft(none, "ats_minimal", "CV", null), offer, none))).toEqual(["remove:skill:s-Photographie"]);
  });

  it("met les éléments utiles en tête, mais garde les expériences dans l'ordre du temps", () => {
    const old: CvDraft = { ...full, sections: full.sections.map((s) => (s.kind === "experience" ? { ...s, entries: [...s.entries].sort((a, b) => a.sourceId.localeCompare(b.sourceId)) } : s)) };
    const d = applyProposals(old, plan(old).proposals, () => true);
    expect(entries(d, "experience")).toEqual(["x2", "x1"]); // le poste actuel, sans rapport avec l'offre, reste devant
    expect(entries(d, "skills")).toEqual(["s-Excel", "s-Python", "s-Docker"]);
    expect(d.sections[0]?.kind).toBe("summary");
    // Une date manque : aucun ordre n'est affirmé.
    const undated = { ...data, experiences: data.experiences.map((x) => ({ ...x, startDate: null })) };
    expect(ids(plan(old, offer, undated))).not.toContain("order:experience");
  });

  it("propose de réafficher une mission masquée qui répond à l'offre", () => {
    const base: CvDraft = { ...full, sections: full.sections.map((s) => (s.kind === "experience" ? { ...s, entries: s.entries.map((e) => (e.sourceId === "x1" ? { ...e, hiddenItems: ["i1", "i2"] } : e)) } : s)) };
    const p = plan(base);
    expect(ids(p)).toContain("item:i1");
    expect(ids(p)).not.toContain("item:i2");
    const d = applyProposals(base, p.proposals, (id) => id === "item:i1");
    expect(d.sections.find((s) => s.kind === "experience")?.entries.find((e) => e.sourceId === "x1")?.hiddenItems).toEqual(["i2"]);
  });

  it("propose d'afficher une rubrique masquée utile", () => {
    const base: CvDraft = { ...full, sections: full.sections.map((s) => (s.kind === "skills" ? { ...s, included: false } : s)) };
    const p = plan(base);
    expect(ids(p)).toContain("show:skills");
    expect(ids(p)).not.toContain("remove:skill:s-Photographie");
    expect(outline(applyProposals(base, p.proposals, (id) => id === "show:skills"), data).sections.map((s) => s.kind)).toContain("skills");
  });
});

describe("CV ciblé : intitulé", () => {
  const headline = (title: string, d = data) => plan(full, { ...offer, title }, d).proposals.find((p) => p.group === "headline");

  it("reprend le poste visé, sans mention de genre, avec un avertissement s'il n'a pas été occupé", () => {
    const p = headline("Analyste SOC (H/F)");
    expect(p?.label).toBe("Afficher « Analyste SOC » sous votre nom");
    expect(p?.caution).toContain("Aucune de vos expériences ne porte ce titre");
    expect(p?.apply(full).texts.headline).toEqual({ text: "Analyste SOC", base: "Technicien support" });
    expect(headline("Vendeur F/H")?.caution).toBeNull();
    expect(headline("Technicien support H/F")).toBeUndefined();
  });

  it.each(["Analyste SOC senior", "Responsable sécurité", "Chef de projet", "Lead Analyst", "Consultant confirmé"])("ne propose pas un niveau que le parcours ne montre pas : %s", (title) => {
    expect(headline(title)).toBeUndefined();
  });

  it.each([
    ["Analyste H/F - ", "Analyste"],
    ["Analyste (F/H/X) SOC", "Analyste SOC"],
    ["Technicien [H/F]", "Technicien"],
    ["Ingénieur R/D", "Ingénieur R/D"],
  ])("nettoie « %s »", (raw, clean) => expect(cleanOfferTitle(raw)).toBe(clean));
});
