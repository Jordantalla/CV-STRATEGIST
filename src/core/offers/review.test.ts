import { describe, expect, it } from "vitest";
import type { JobOffer, Requirement } from "../../lib/ipc";
import { analyzeOffer } from "./analyze";
import { countByImportance, draftFromAnalysis, draftFromSaved, rowErrors, toInput } from "./review";

const TEXT = "Entreprise : Société fictive\nContrat : CDI\n\nProfil\nExcel obligatoire.\nConnaissance de Splunk.";
const offer = (patch: Partial<JobOffer> = {}): JobOffer => ({
  id: "o", title: "Offre", company: null, location: null, contractType: null, experienceLevel: null, targetId: null, source: "text",
  text: TEXT, reviewedAt: null, reviewStale: false, requirementCount: 0, mandatoryCount: 0, createdAt: "", updatedAt: "", ...patch,
});
const saved = (label: string, patch: Partial<Requirement> = {}): Requirement => ({
  category: "tool", label, importance: "mandatory", origin: "rule", quote: null, ...patch,
});
const labels = (rows: { label: string; importance: string | null }[]) => rows.map((r) => `${r.importance ?? "-"} ${r.label}`);

describe("vérification d'une offre", () => {
  it("première analyse : propose les informations manquantes, sans remplacer celles saisies", () => {
    const d = draftFromAnalysis(offer({ company: "Nom saisi" }), [], analyzeOffer(TEXT, ""));
    expect(d.info).toMatchObject({ company: "Nom saisi", contractType: "permanent" });
    expect(d.infoQuote).toEqual({ contractType: "Contrat : CDI" });
    expect(labels(d.rows)).toEqual(["mandatory Excel", "to_confirm Splunk"]);
  });

  it("nouvelle analyse : garde les corrections et les ajouts, retire ce qui a disparu du texte", () => {
    const before = [saved("Excel", { importance: "desired" }), saved("Jira"), saved("Outil maison", { origin: "user" })];
    const d = draftFromAnalysis(offer(), before, analyzeOffer(TEXT, ""));
    expect(labels(d.rows)).toEqual(["mandatory Outil maison", "desired Excel", "to_confirm Splunk"]);
    expect(d.rows[1]?.cue).toBeNull();
  });

  it("signale un libellé vide ou trop long, et enregistre sans les champs d'affichage", () => {
    const d = draftFromSaved(offer(), [saved("Excel"), saved(" "), saved("x".repeat(301))]);
    expect([...rowErrors(d.rows).values()]).toEqual(["required", "too_long"]);
    expect(toInput(offer(), { ...d, rows: d.rows.slice(0, 1) })).toEqual({
      company: null, location: null, contractType: null, experienceLevel: null, text: TEXT, requirements: [saved("Excel")],
    });
    expect(countByImportance(d.rows).mandatory).toBe(3);
  });
});
