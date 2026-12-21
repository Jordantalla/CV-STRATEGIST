import { describe, expect, it } from "vitest";
import type { CvRenderData } from "../../lib/ipc";
import { PENALTY } from "./structure";
import { auditWriting, SENTENCE_MAX, TERM_TOTAL } from "./writing";

const draft = {
  template: "ats_minimal" as const,
  sections: (["summary", "experience", "skills"] as const).map((kind) => ({ kind, title: { summary: "Présentation", experience: "Expériences", skills: "Compétences" }[kind], included: true, pageBreakBefore: false, entries: [] })),
};
const GOOD = "Technicien support au contact des utilisateurs, attentif et rigoureux.";
const cv = (bullets: string[], summary: string | null = GOOD, skills: string[] = []): CvRenderData => ({
  lang: "fr", template: "ats_minimal", person: { name: "Camille Exemple", headline: null, contacts: [] },
  layout: { fontSize: 10.5, marginMm: 18, accent: "#1f4e79", maxPages: 2 },
  sections: [
    ...(summary ? [{ kind: "text" as const, title: "Présentation", text: summary }] : []),
    { kind: "entries", title: "Expériences", entries: [{ title: "Technicien support", org: null, place: null, period: "2022", bullets }] },
    ...(skills.length > 0 ? [{ kind: "list" as const, title: "Compétences", items: skills }] : []),
  ],
});
const rules = (bullets: string[], summary?: string | null, skills?: string[]) => auditWriting(draft, cv(bullets, summary, skills)).findings.map((f) => f.rule);

describe("contrôles de rédaction", () => {
  it("un texte soigné n'a aucune remarque : 100", () => {
    const bullets = ["Accueil de 30 utilisateurs par jour, à distance et sur site", "Réduction du délai de 2,5 jours à 1 jour", "Suivi des demandes : ouverture, tri, clôture", "Nous nous sommes appuyés sur .NET et l'offre d'e-mail…"];
    expect(auditWriting(draft, cv(bullets))).toEqual({ score: 100, findings: [] });
  });

  it.each([
    ["line_twice", ["Accueil des clients", "Accueil des clients."]],
    ["word_doubled", ["Suivi des des demandes"]],
    ["vague", ["Gestion des tickets, etc."]],
    ["vague", ["Tâches diverses au bureau"]],
    ["first_person", ["J'ai suivi les demandes"]],
    ["punctuation", ["Suivi ,puis clôture"]],
    ["punctuation", ["Suivi  des demandes"]],
    ["uppercase", ["SUIVI DES DEMANDES CLIENTS"]],
    ["sentence_long", [Array.from({ length: SENTENCE_MAX + 1 }, (_, i) => `mot${i}`).join(" ")]],
    ["final_period", ["Accueil.", "Suivi", "Clôture"]],
    ["same_start", ["Gestion du parc", "Gestion des accès", "Gestion des stocks", "Gestion des achats"]],
    ["entry_bare", ["Outils : Excel"]],
  ])("%s", (rule, bullets) => {
    expect(rules(bullets)).toContain(rule);
  });

  it("limites : une phrase à la limite exacte et la première personne dans la présentation sont acceptées", () => {
    expect(rules([Array.from({ length: SENTENCE_MAX }, (_, i) => `mot${i}`).join(" ")])).toEqual([]);
    expect(rules(["Accueil"], "Je cherche un poste de technicien support après deux ans d'expérience.")).toEqual([]);
  });

  it("répétition d'un terme : dans une phrase, ou sur tout le CV, compétences comprises", () => {
    expect(rules(["Splunk, encore Splunk et toujours Splunk"])).toContain("term_repeated");
    const lines = (n: number) => ["Alertes", "Rapports", "Recherches", "Tableaux", "Requêtes", "Incidents", "Formations"].slice(0, n).map((w) => `${w} dans Splunk`);
    expect(rules(lines(TERM_TOTAL))).not.toContain("term_repeated");
    expect(rules(lines(TERM_TOTAL), GOOD, ["Splunk"])).toContain("term_repeated");
  });

  it("présentation trop courte ou trop longue", () => {
    expect(rules(["Accueil"], "Technicien.")).toContain("summary_short");
    expect(rules(["Accueil"], Array.from({ length: 95 }, (_, i) => `mot${i}${i % 10 === 9 ? "." : ""}`).join(" "))).toEqual(["summary_long"]);
  });

  it("un même tic répété ne coûte qu'une fois ; aucun texte : pas de note", () => {
    const r = auditWriting(draft, cv(["Tri, etc.", "Suivi, etc.", "Accueil, etc.", "Clôture, etc."]));
    expect(r.findings).toHaveLength(1);
    expect(r.score).toBe(100 - PENALTY.suggestion);
    expect(r.findings[0]?.message).toContain("et 1 de plus");
    expect(auditWriting(draft, cv([], null)).score).toBeNull();
  });
});
