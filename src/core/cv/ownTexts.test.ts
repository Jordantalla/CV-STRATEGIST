import { describe, expect, it } from "vitest";
import type { Experience } from "../../lib/ipc";
import type { ProfileData } from "../profile/gaps";
import { toggleItem, updateSection } from "./draft";
import { defaultLayout } from "./layout";
import { hasEmptyText, setItemText, setOwnText, staleTexts, startFrom } from "./ownTexts";
import { resolveCv, type CvDraft, type Source } from "./resolve";
import { restoreVersion } from "./versions";

const data = (headline: string | null = "Technicien", mission = "Mission A") =>
  ({
    profile: { firstName: "Camille", lastName: "Exemple", headline, careerSummary: "Présentation du profil", contacts: {} },
    experiences: [
      {
        id: "x1", kind: "job", title: "Technicien support", organization: null, contractType: null, location: null, startDate: "2023", endDate: "2024", isCurrent: false, tools: null,
        items: [{ id: "i1", kind: "mission", text: mission }, { id: "i2", kind: "result", text: "Résultat B" }],
      } as unknown as Experience,
    ],
    education: [], skills: [], certifications: [], projects: [], languages: [],
  }) as unknown as ProfileData;

const draft: CvDraft = {
  title: "CV",
  targetId: null,
  template: "ats_minimal",
  language: "fr",
  layout: defaultLayout("ats_minimal"),
  texts: { headline: null, summary: null },
  contacts: [],
  sections: [
    { kind: "summary", title: "Profil", included: true, pageBreakBefore: false, entries: [] },
    { kind: "experience", title: "Expérience", included: true, pageBreakBefore: false, entries: [{ sourceType: "experience", sourceId: "x1", hiddenItems: [], itemTexts: [], titleText: null }] },
  ],
};
const own = (d: CvDraft, text = "Mission reformulée") => setItemText(d, "experience", 0, "i1", { ...startFrom("Mission A"), text });

describe("textes propres à un CV", () => {
  it("remplacent le texte du profil dans le contenu du CV, sans changer le profil ni le reste de l'entrée", () => {
    const d = own(setOwnText(setOwnText(draft, "headline", { text: "Analyste GRC", base: "Technicien" }), "summary", { text: "Pour ce poste", base: "Présentation du profil" }));
    const profile = data();
    const before = JSON.stringify(profile);
    const cv = resolveCv(d, profile);
    expect(cv.person.headline).toBe("Analyste GRC");
    expect(cv.sections[0]).toMatchObject({ kind: "text", text: "Pour ce poste" });
    expect(cv.sections[1]).toMatchObject({ entries: [{ title: "Technicien support", period: "2023 – 2024", bullets: ["Mission reformulée", "Résultat B"] }] });
    expect(JSON.stringify(profile)).toBe(before);
    expect(draft.texts.headline).toBeNull();
  });

  it("retour au profil : le CV suit de nouveau le profil", () => {
    const back = setItemText(own(draft), "experience", 0, "i1", null);
    expect(back).toEqual(draft);
    expect(resolveCv(back, data(null, "Mission corrigée")).sections[1]).toMatchObject({ entries: [{ bullets: ["Mission corrigée", "Résultat B"] }] });
  });

  it("une présentation propre s'affiche même si celle du profil est vide", () => {
    const empty = data();
    empty.profile.careerSummary = null;
    expect(resolveCv(draft, empty).sections.map((s) => s.kind)).toEqual(["entries"]);
    expect(resolveCv(setOwnText(draft, "summary", { text: "Ici", base: "" }), empty).sections[0]).toMatchObject({ text: "Ici" });
  });

  it("signale un profil modifié depuis, seulement pour ce qui est affiché", () => {
    const d = own(setOwnText(draft, "headline", startFrom("Technicien")));
    expect(staleTexts(d, data())).toEqual([]);
    expect(staleTexts(d, data("Ingénieur", "Mission corrigée"))).toEqual(["intitulé", "un élément de « Technicien support »"]);
    expect(staleTexts(d, data(null))).toEqual(["intitulé"]);
    expect(staleTexts(toggleItem(d, "experience", 0, "i1"), data("Technicien", "Mission corrigée"))).toEqual([]);
    expect(staleTexts(updateSection(d, "experience", { included: false }), data("Technicien", "Mission corrigée"))).toEqual([]);
  });

  it("un texte vide est refusé, mais ne bloque pas une fois masqué", () => {
    const empty = own(draft, "  ");
    expect(hasEmptyText(empty)).toBe(true);
    expect(hasEmptyText(toggleItem(empty, "experience", 0, "i1"))).toBe(false);
    expect(hasEmptyText(updateSection(empty, "experience", { included: false }))).toBe(false);
    const summary = setOwnText(draft, "summary", { text: "", base: "x" });
    expect(hasEmptyText(updateSection(summary, "summary", { included: false }))).toBe(false);
    // Un texte écrit, lui, est gardé même masqué.
    expect(toggleItem(own(draft), "experience", 0, "i1").sections[1]?.entries[0]?.itemTexts).toHaveLength(1);
  });

  it("restaurer une version reprend ses textes propres, sauf ceux d'un élément supprimé", () => {
    const state = setOwnText(setItemText(own(draft), "experience", 0, "i-supprime", { text: "a", base: "b" }), "headline", startFrom("Technicien"));
    const source: Source = { type: "experience", id: "x1", label: "x", detail: null, items: [{ id: "i1", text: "Mission A" }] };
    const r = restoreVersion(state, new Map([["experience:x1", source]]), new Set());
    expect(r.dropped).toBe(1);
    expect(r.draft.texts.headline?.text).toBe("Technicien");
    expect(r.draft.sections[1]?.entries[0]?.itemTexts.map((t) => t.itemId)).toEqual(["i1"]);
  });
});
