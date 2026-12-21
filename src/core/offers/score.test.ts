import { describe, expect, it } from "vitest";
import type { Importance, RequirementCategory } from "../../lib/ipc";
import type { MatchResult, MatchStatus } from "./match";
import { DEFAULT_WEIGHTS, scoreOffer } from "./score";

const r = (category: RequirementCategory, status: MatchStatus, importance: Importance = "mandatory", label = category as string): MatchResult => ({
  requirement: { category, label, importance, origin: "rule", quote: null },
  status,
  reason: "",
  proofs: [],
  advice: null,
});
const score = (...results: MatchResult[]) => scoreOffer(results, DEFAULT_WEIGHTS);

describe("score de compatibilité", () => {
  it("les pondérations du cahier des charges font 100", () => {
    expect(Object.values(DEFAULT_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("exemple refait à la main, avec redistribution des critères absents de l'offre", () => {
    // Compétences : (3×1 + 2×0) / 5 = 60 %, poids 30. Outils : (3×0,5) / 3 = 50 %, poids 15. Langues : 100 %, poids 5.
    // (30×0,6 + 15×0,5 + 5×1) / 50 = 61 %.
    const s = score(r("skill", "direct"), r("skill", "absent", "desired"), r("technology", "transferable"), r("language", "direct"));
    expect(s.value).toBe(61);
    const by = Object.fromEntries(s.criteria.map((c) => [c.criterion, c]));
    expect(by.skills).toMatchObject({ weight: 30, applied: 60, points: 3, max: 5, contribution: 36 });
    expect(by.tools).toMatchObject({ applied: 30, points: 1.5, max: 3, contribution: 15 });
    expect(by.languages).toMatchObject({ applied: 10, contribution: 10 });
    expect(by.experience).toMatchObject({ weight: 25, applied: 0, max: 0, contribution: 0 });
  });

  it("bornes : tout direct = 100, tout absent = 0", () => {
    const all = (status: MatchStatus) => score(...(["skill", "tool", "degree", "experience", "certification", "language"] as const).map((c) => r(c, status)));
    expect(all("direct").value).toBe(100);
    expect(all("absent").value).toBe(0);
  });

  it("le total n'est jamais arrondi en faveur du candidat, sans perdre un 100 exact", () => {
    expect(score(r("skill", "direct", "desired"), r("skill", "absent", "complementary")).value).toBe(66);
    const thirds = { skills: 1, experience: 1, education: 1, tools: 0, certifications: 0, languages: 0 };
    expect(scoreOffer([r("skill", "direct"), r("experience", "direct"), r("degree", "direct")], thirds).value).toBe(100);
  });

  it("le doute ne rapporte rien ; le maximum possible est donné à part", () => {
    const s = score(r("skill", "direct"), r("skill", "to_confirm"));
    expect(s).toMatchObject({ value: 50, best: 100 });
    expect(score(r("skill", "direct"), r("skill", "absent"))).toMatchObject({ value: 50, best: 50 });
  });

  it("qualités et missions ne comptent pas ; sans exigence comptée, pas de score", () => {
    expect(score(r("skill", "direct"), r("quality", "to_confirm"))).toMatchObject({ value: 100, counted: 1, uncounted: 1 });
    expect(score(r("quality", "to_confirm"))).toMatchObject({ value: null, best: null, counted: 0 });
    expect(score()).toMatchObject({ value: null });
  });

  it("un poids nul retire le critère ; s'il ne reste rien, pas de score", () => {
    const weights = { ...DEFAULT_WEIGHTS, languages: 0 };
    expect(scoreOffer([r("skill", "direct"), r("language", "absent")], weights).value).toBe(100);
    expect(scoreOffer([r("language", "direct")], weights).value).toBeNull();
  });

  it("une obligatoire absente reste signalée, même avec un score élevé", () => {
    const s = score(...Array.from({ length: 20 }, () => r("skill", "direct")), r("skill", "absent", "mandatory", "Splunk"));
    expect(s.value).toBeGreaterThan(90);
    expect(s.missing).toEqual(["Splunk"]);
  });
});
