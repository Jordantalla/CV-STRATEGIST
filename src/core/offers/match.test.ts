import { describe, expect, it } from "vitest";
import type { Certification, Education, Experience, Language, Project, Requirement, Skill } from "../../lib/ipc";
import type { ProfileData } from "../profile/gaps";
import { matchOffer, type MatchResult } from "./match";

const TODAY = "2026-12";
const stamp = { createdAt: "", updatedAt: "" };
const exp = (p: Partial<Experience>): Experience => ({
  id: "x1", kind: "job", title: "Analyste", organization: "Société fictive", contractType: null, startDate: "2024-01", endDate: null, isCurrent: true,
  location: null, tools: null, items: [], ...stamp, ...p,
});
const skill = (name: string, p: Partial<Skill> = {}): Skill => ({
  id: `s-${name}`, name, category: "it", declaredLevel: null, masteryStatus: "professional", usageContext: null, evidence: [], ...stamp, ...p,
});
const project = (p: Partial<Project>): Project => ({
  id: "p1", name: "Projet fictif", kind: "personal", status: "completed", goal: null, context: null, description: null, technologies: null,
  contributions: null, results: null, repoUrl: null, demoUrl: null, ...stamp, ...p,
});
const edu = (p: Partial<Education>): Education => ({
  id: "e1", institution: "École fictive", degree: "Master", specialty: "Cybersécurité", startDate: null, endDate: null, location: null,
  description: null, status: "obtained", ...stamp, ...p,
});
const cert = (name: string, status: Certification["status"]): Certification => ({
  id: `c-${name}`, name, issuer: null, date: null, duration: null, credentialId: null, verificationUrl: null, status, ...stamp,
});
const lang = (name: string, overallLevel: Language["overallLevel"]): Language => ({
  id: `l-${name}`, name, overallLevel, listening: null, speaking: null, reading: null, writing: null, certification: null, ...stamp,
});
const profile = (p: Partial<ProfileData> = {}, careerSummary: string | null = null): ProfileData => ({
  profile: {
    firstName: null, lastName: null, headline: null, currentStatus: null, field: null, careerObjective: null, careerSummary,
    soughtPositionTypes: null, mobility: null, availability: null, updatedAt: null,
    contacts: { email: null, phone: null, city: null, country: null, linkedin: null, github: null, portfolio: null, website: null },
  },
  education: [], experiences: [], skills: [], certifications: [], projects: [], languages: [], ...p,
});
const req = (category: Requirement["category"], label: string, p: Partial<Requirement> = {}): Requirement => ({
  category, label, importance: "mandatory", origin: "rule", quote: null, ...p,
});
const one = (data: ProfileData, r: Requirement, title = "Analyste GRC"): MatchResult => {
  const result = matchOffer(data, [r], title, TODAY).results[0];
  if (!result) throw new Error("aucun résultat");
  return result;
};
const by = (...ids: string[]) => ids.map((sourceId) => ({ sourceType: sourceId.startsWith("p") ? ("project" as const) : sourceId.startsWith("e") ? ("education" as const) : ("experience" as const), sourceId }));

describe("compétences, outils et technologies", () => {
  const excel = req("tool", "Excel");

  it("directe : utilisée dans une expérience ou un projet, avec la preuve", () => {
    const r = one(profile({ experiences: [exp({ tools: "Excel, Word" })] }), excel);
    expect(r).toMatchObject({ status: "direct", proofs: [{ rubric: "experience", entityId: "x1", excerpt: "Excel, Word" }] });
    expect(one(profile({ experiences: [exp({})], skills: [skill("Microsoft Excel", { evidence: by("x1") })] }), excel).status).toBe("direct");
  });

  it("déclarée sans justificatif : à confirmer, jamais directe", () => {
    const r = one(profile({ skills: [skill("Excel", { declaredLevel: "expert" })] }), excel);
    expect(r.status).toBe("to_confirm");
    expect(r.advice?.route).toBe("profil/competences");
  });

  it("un justificatif supprimé, prévu ou seulement scolaire ne suffit pas pour « directe »", () => {
    expect(one(profile({ skills: [skill("Excel", { evidence: by("x9") })] }), excel).status).toBe("to_confirm");
    expect(one(profile({ education: [edu({})], skills: [skill("Excel", { evidence: by("e1") })] }), excel).status).toBe("partial");
    expect(one(profile({ education: [edu({ status: "in_progress" })], skills: [skill("Excel", { evidence: by("e1") })] }), excel).status).toBe("to_confirm");
  });

  it.each(["learning", "theoretical", "lab"] as const)("un statut « %s » reste partiel, même cité dans une expérience", (masteryStatus) => {
    const data = profile({ experiences: [exp({ tools: "Excel" })], skills: [skill("Excel", { masteryStatus, evidence: by("x1") })] });
    expect(one(data, excel).status).toBe("partial");
  });

  it("apprendre un outil dérivé ne diminue pas la compétence principale", () => {
    const python = req("technology", "Python");
    const flask = skill("Flask", { masteryStatus: "learning" });
    expect(one(profile({ experiences: [exp({ tools: "Python" })], skills: [flask] }), python).status).toBe("direct");
    expect(one(profile({ skills: [flask] }), python).status).toBe("partial");
  });

  it("un niveau débutant reste partiel", () => {
    const data = profile({ experiences: [exp({})], skills: [skill("Excel", { declaredLevel: "beginner", evidence: by("x1") })] });
    expect(one(data, excel).status).toBe("partial");
  });

  it("un projet personnel est nommé comme tel, un projet abandonné reste partiel", () => {
    const r = one(profile({ projects: [project({ technologies: "Python" })] }), req("technology", "Python"));
    expect(r.status).toBe("direct");
    expect(r.proofs[0]?.detail).toMatch(/Projet personnel/);
    expect(r.reason).not.toMatch(/professionnel/i);
    expect(one(profile({ projects: [project({ technologies: "Python", status: "abandoned" })] }), req("technology", "Python")).status).toBe("partial");
  });

  it("transférable : outil du même domaine réellement utilisé, nommé dans la raison", () => {
    const r = one(profile({ experiences: [exp({ tools: "Tableau" })] }), req("tool", "Power BI"));
    expect(r.status).toBe("transferable");
    expect(r.reason).toContain("Tableau");
    // Un outil proche seulement déclaré ne transfère rien.
    expect(one(profile({ skills: [skill("Tableau")] }), req("tool", "Power BI")).status).toBe("absent");
  });

  it("cité seulement dans la présentation : à confirmer ; nulle part : absente", () => {
    expect(one(profile({}, "Passionné par Splunk"), req("tool", "Splunk")).status).toBe("to_confirm");
    expect(one(profile(), req("tool", "Splunk"))).toMatchObject({ status: "absent", proofs: [] });
  });

  it("plusieurs termes dans une exigence : le moins couvert décide", () => {
    const r = one(profile({ experiences: [exp({ tools: "Python" })] }), req("technology", "Python et Kotlin"));
    expect(r.status).toBe("absent");
    expect(r.reason).toContain("Kotlin");
  });

  it("terme hors vocabulaire : cherché tel quel ; phrase libre : à confirmer", () => {
    const data = profile({ experiences: [exp({ items: [{ id: "i", kind: "mission", text: "Suivi dans Outil-Maison v2" }] })] });
    expect(one(data, req("tool", "outil maison")).status).toBe("direct");
    expect(one(data, req("tool", "Autre Outil")).status).toBe("absent");
    expect(one(data, req("skill", "Savoir présenter un dossier complet devant un comité")).status).toBe("to_confirm");
  });

  it("une qualité sans exemple est à confirmer, pas absente", () => {
    expect(one(profile(), req("quality", "Rigueur")).status).toBe("to_confirm");
  });
});

describe("certifications", () => {
  const lead = req("certification", "ISO 27001 Lead Implementer");
  it.each([
    ["obtained", "direct"],
    ["in_progress", "partial"],
    ["planned", "absent"],
  ] as const)("%s → %s", (status, expected) => {
    expect(one(profile({ certifications: [cert("ISO/IEC 27001 Lead Implementer", status)] }), lead).status).toBe(expected);
  });

  it("une certification proche obtenue est transférable, une compétence ne la remplace pas", () => {
    expect(one(profile({ certifications: [cert("ISO 27001 Lead Auditor", "obtained")] }), lead).status).toBe("transferable");
    expect(one(profile({ experiences: [exp({ tools: "ISO 27001" })] }), lead).status).toBe("absent");
  });

  it("une certification obtenue ne prouve pas l'usage", () => {
    expect(one(profile({ certifications: [cert("ISO 27001 Lead Implementer", "obtained")] }), req("skill", "ISO 27001")).status).toBe("partial");
    expect(one(profile({ certifications: [cert("ISO 27001 Lead Implementer", "planned")] }), req("skill", "ISO 27001")).status).toBe("absent");
  });

  it("permis non mentionné : à confirmer", () => {
    expect(one(profile(), req("certification", "Permis B")).status).toBe("to_confirm");
  });
});

describe("diplômes", () => {
  const bac5 = req("degree", "Bac+5 en cybersécurité");
  it.each([
    [{}, "direct"],
    [{ status: "in_progress" }, "partial"],
    [{ status: "interrupted" }, "absent"],
    [{ degree: "Licence" }, "absent"],
    [{ specialty: "Histoire" }, "to_confirm"],
    [{ degree: "Titre fictif" }, "to_confirm"],
    [{ status: "in_progress", specialty: "Histoire" }, "to_confirm"],
  ] as [Partial<Education>, string][])("%j → %s", (p, expected) => {
    expect(one(profile({ education: [edu(p)] }), bac5).status).toBe(expected);
  });

  it("diplôme en préparation : suffit seulement si l'offre le demande ainsi", () => {
    const data = profile({ education: [edu({ status: "in_progress" })] });
    expect(one(data, req("degree", "Bac+5", { quote: "Vous préparez un Bac+5." }))).toMatchObject({ status: "direct" });
    expect(one(data, req("degree", "Bac+5", { quote: "Bac+5 obtenu." })).status).toBe("partial");
  });
});

describe("expérience", () => {
  const three = req("experience", "3 ans d'expérience en développement");
  const dev = (p: Partial<Experience>) => profile({ experiences: [exp({ title: "Développeur", ...p })] });

  it("compte les durées sans les arrondir à l'avantage du candidat", () => {
    expect(one(dev({ startDate: "2023-11" }), three).status).toBe("direct");
    expect(one(dev({ startDate: "2024-01" }), three).status).toBe("partial");
    // Années seules : durée minimale (fin 2022 à début 2025 = 2 ans et 1 mois).
    expect(one(dev({ startDate: "2022", endDate: "2025", isCurrent: false }), three)).toMatchObject({ status: "partial" });
  });

  it("deux emplois en même temps ne comptent pas double", () => {
    const data = profile({ experiences: [exp({ title: "Développeur", startDate: "2025-01" }), exp({ id: "x2", title: "Développeur", startDate: "2025-01" })] });
    expect(one(data, three)).toMatchObject({ status: "partial" });
    expect(one(data, three).reason).toContain("1 an et 11 mois");
  });

  it("stage, alternance et projets ne sont pas présentés comme des emplois", () => {
    const stage = one(dev({ kind: "internship", startDate: "2020-01" }), three);
    expect(stage.status).toBe("partial");
    expect(stage.reason).toMatch(/stage/i);
    expect(one(dev({ kind: "personal_project", startDate: "2020-01" }), three).status).toBe("absent");
  });

  it("durée suffisante dans un autre domaine : à confirmer", () => {
    expect(one(profile({ experiences: [exp({ title: "Vendeur", startDate: "2015-01" })] }), three).status).toBe("to_confirm");
  });

  it("un emploi sans rapport n'est ni compté, ni cité, ni mis en valeur", () => {
    const similar = req("experience", "3 ans d'expérience sur un poste similaire");
    const jobs = [exp({ title: "Analyste GRC", kind: "apprenticeship", startDate: "2025-01" }), exp({ id: "x2", title: "Vendeur", startDate: "2025-01" })];
    const report = matchOffer(profile({ experiences: jobs }), [similar], "Analyste GRC", TODAY);
    expect(report.results[0]?.proofs.map((p) => p.entityId)).toEqual(["x1"]);
    expect(report.results[0]?.reason).not.toMatch(/emploi/);
    expect(report.secondary.map((s) => s.entityId)).toEqual(["x2"]);
    expect(one(profile({ experiences: jobs.slice(1) }), similar)).toMatchObject({ status: "to_confirm", proofs: [] });
  });

  it("dates manquantes : à confirmer", () => {
    expect(one(dev({ startDate: null, isCurrent: false }), three).status).toBe("to_confirm");
  });
});

describe("langues", () => {
  it.each([
    ["Anglais", null, "C1", "direct"],
    ["Anglais", null, "A2", "partial"],
    ["Anglais courant", null, "B2", "partial"],
    ["Anglais courant", null, "native", "direct"],
    ["Anglais", "Niveau d'anglais B2 exigé.", "B1", "partial"],
    ["Anglais", "Niveau d'anglais B2 exigé.", "B2", "direct"],
    ["Anglais B2", null, null, "to_confirm"],
    ["Espagnol", null, "C1", "absent"],
  ] as const)("%s (%s), profil %s → %s", (label, quote, level, expected) => {
    expect(one(profile({ languages: [lang("Anglais", level)] }), req("language", label, { quote })).status).toBe(expected);
  });
});

describe("rapport", () => {
  const data = profile({
    experiences: [exp({ tools: "Excel, Python" }), exp({ id: "x2", title: "Vendeur" })],
    certifications: [cert("CISM", "planned")],
  });
  const reqs = [
    req("tool", "Excel", { importance: "desired" }),
    req("technology", "Python"),
    req("tool", "Splunk"),
    req("tool", "Jira", { importance: "complementary" }),
    req("mission", "Suivre les risques", { importance: null }),
  ];
  const report = matchOffer(data, reqs, "Analyste", TODAY);

  it("une exigence obligatoire absente reste en tête ; les missions ne sont pas notées", () => {
    expect(report.results.map((r) => r.requirement.label)).toEqual(["Splunk", "Python", "Excel", "Jira"]);
    expect(report.counts).toEqual({ direct: 2, transferable: 0, partial: 0, absent: 2, to_confirm: 0 });
  });

  it("éléments à valoriser et secondaires viennent du profil", () => {
    expect(report.highlights.map((h) => [h.entityId, h.requirements])).toEqual([["x1", ["Python", "Excel"]]]);
    expect(report.secondary.map((s) => s.entityId)).toEqual(["x2", "c-CISM"]);
  });

  it("tout résultat a une raison ; sans preuve, jamais directe, partielle ni transférable", () => {
    for (const r of report.results) {
      expect(r.reason.length).toBeGreaterThan(10);
      if (r.proofs.length === 0) expect(["absent", "to_confirm"]).toContain(r.status);
    }
  });

  it("profil vide : aucune correspondance", () => {
    for (const r of matchOffer(profile(), reqs, "", TODAY).results) expect(["absent", "to_confirm"]).toContain(r.status);
  });
});
