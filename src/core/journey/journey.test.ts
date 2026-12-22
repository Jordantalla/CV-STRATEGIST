import { describe, expect, it } from "vitest";
import type { CvListItem, JobOffer } from "../../lib/ipc";
import { EMPTY, journeyOf, readSaved, toggleMark } from "./journey";

const offer = (p: Partial<JobOffer> = {}): JobOffer => ({
  id: "o1", title: "Analyste SOC", company: null, location: null, contractType: null, experienceLevel: null, targetId: null, source: "text", text: "Texte fictif",
  reviewedAt: null, reviewStale: false, requirementCount: 0, mandatoryCount: 0, createdAt: "", updatedAt: "", ...p,
});
const cv = (offerId: string | null, id = "c1"): CvListItem => ({ id, title: "CV", targetId: null, targetTitle: null, offerId, offerTitle: null, template: "ats_minimal", language: "fr", createdAt: "", updatedAt: "" });

describe("parcours guidé", () => {
  it("sans offre suivie : seule la première étape est ouverte", () => {
    const j = journeyOf(EMPTY, [offer()], []);
    expect(j.states).toMatchObject({ 1: "todo", 2: "locked", 6: "locked", 9: "locked" });
    expect(j.current).toBe(1);
    expect(j.doneCount).toBe(0);
  });

  it("l'état se lit dans les données : contrat, exigences vérifiées, CV préparé pour l'offre", () => {
    const saved = { offerId: "o1", marks: {} };
    let j = journeyOf(saved, [offer()], [cv(null)]);
    expect(j.states).toMatchObject({ 1: "done", 2: "todo", 3: "done", 4: "todo", 5: "todo", 6: "todo", 7: "locked" });
    expect(j.current).toBe(2);
    j = journeyOf(saved, [offer({ contractType: "internship", reviewedAt: "2026-12-22", requirementCount: 4 })], [cv("autre", "c0"), cv("o1", "c2")]);
    expect(j.cv?.id).toBe("c2");
    expect(j.states).toMatchObject({ 2: "done", 4: "done", 5: "todo", 6: "done", 7: "todo" });
    expect(j.current).toBe(5);
    // Texte de l'offre modifié depuis la vérification : l'analyse est à refaire.
    expect(journeyOf(saved, [offer({ reviewedAt: "x", reviewStale: true, requirementCount: 4 })], []).states[4]).toBe("todo");
  });

  it("étapes marquées à la main, par offre ; tout fait : plus d'étape en cours", () => {
    let saved = toggleMark({ offerId: "o1", marks: {} }, 5, true);
    for (const n of [7, 8, 9] as const) saved = toggleMark(saved, n, true);
    const ready = offer({ contractType: "permanent", reviewedAt: "x", requirementCount: 2 });
    const j = journeyOf(saved, [ready], [cv("o1")]);
    expect(j.current).toBeNull();
    expect(j.doneCount).toBe(9);
    expect(journeyOf({ ...saved, offerId: "o2" }, [ready, offer({ id: "o2" })], []).states[5]).toBe("todo");
    expect(journeyOf(toggleMark(saved, 8, false), [ready], [cv("o1")]).current).toBe(8);
    expect(toggleMark(EMPTY, 5, true)).toBe(EMPTY);
  });

  it("offre supprimée depuis : on repart de la première étape", () => {
    expect(journeyOf({ offerId: "disparue", marks: {} }, [offer()], []).current).toBe(1);
  });

  it("état gardé illisible ou modifié à la main : ignoré", () => {
    expect(readSaved(null)).toEqual(EMPTY);
    expect(readSaved("{pas du json")).toEqual(EMPTY);
    expect(readSaved(JSON.stringify({ offerId: "o1", marks: { o1: [12] } }))).toEqual(EMPTY);
    expect(readSaved(JSON.stringify({ offerId: "o1", marks: { o1: [5] } }))).toEqual({ offerId: "o1", marks: { o1: [5] } });
  });
});
