import { defaultLayout } from "./layout";
import { describe, expect, it } from "vitest";
import { CV_SECTION_KINDS, CV_TEMPLATES, type CvDocument } from "../../lib/ipc";
import { DEFAULT_TEMPLATE, JUNIOR_ORDER, TEMPLATES } from "./templates";
import { addEntry, applySectionOrder, moveEntry, moveEntryTo, moveSection, moveSectionTo, moveTo, removeEntry, sameDraft, toDraft, toggleContact, toggleItem, updateSection, usedSources } from "./draft";

const cv: CvDocument = {
  id: "cv1",
  title: "CV",
  offer: null,
  targetId: null,
  template: "ats_minimal",
  language: "fr",
  layout: defaultLayout("ats_minimal"),
  texts: { headline: null, summary: null },
  contacts: ["email", "phone"],
  sections: [
    { kind: "summary", title: "Profil", included: true, pageBreakBefore: false, entries: [] },
    {
      kind: "experience",
      title: "Expérience",
      included: true,
      pageBreakBefore: false,
      entries: [
        { id: "a", sourceType: "experience", sourceId: "x1", hiddenItems: [], itemTexts: [], titleText: null },
        { id: "b", sourceType: "experience", sourceId: "x2", hiddenItems: ["i9"], itemTexts: [], titleText: null },
      ],
    },
    { kind: "projects", title: "Projets", included: true, pageBreakBefore: false, entries: [] },
  ],
  createdAt: "x",
  updatedAt: "x",
};

const kinds = (d: ReturnType<typeof toDraft>) => d.sections.map((s) => s.kind);
const ids = (d: ReturnType<typeof toDraft>, i = 1) => d.sections[i]?.entries.map((e) => e.sourceId);

describe("brouillon d'un CV", () => {
  it("reprend l'état enregistré sans les identifiants internes", () => {
    const d = toDraft(cv);
    expect(d.sections[1]?.entries[1]).toEqual({ sourceType: "experience", sourceId: "x2", hiddenItems: ["i9"], itemTexts: [], titleText: null });
    expect(sameDraft(d, toDraft(cv))).toBe(true);
  });

  it("déplace les rubriques et les entrées, sans sortir des limites", () => {
    const d = toDraft(cv);
    expect(kinds(moveSection(d, 1, -1))).toEqual(["experience", "summary", "projects"]);
    expect(kinds(moveSection(d, 0, -1))).toEqual(kinds(d));
    expect(kinds(moveSection(d, 2, 1))).toEqual(kinds(d));
    expect(ids(moveEntry(d, "experience", 0, 1))).toEqual(["x2", "x1"]);
    expect(ids(moveEntry(d, "experience", 1, 1))).toEqual(["x1", "x2"]);
    expect(kinds(d)).toEqual(["summary", "experience", "projects"]); // l'original est intact
  });

  it("ajoute une source une seule fois dans tout le CV, et la retire", () => {
    const d = toDraft(cv);
    expect(addEntry(d, "projects", { type: "experience", id: "x1" })).toBe(d);
    const added = addEntry(d, "projects", { type: "project", id: "p1" });
    expect(added.sections[2]?.entries).toEqual([{ sourceType: "project", sourceId: "p1", hiddenItems: [], itemTexts: [], titleText: null }]);
    expect(usedSources(added)).toEqual(new Set(["experience:x1", "experience:x2", "project:p1"]));
    expect(ids(removeEntry(added, "experience", 0))).toEqual(["x2"]);
  });

  it("masque et réaffiche un élément détaillé", () => {
    const d = toDraft(cv);
    const hidden = toggleItem(d, "experience", 0, "i1");
    expect(hidden.sections[1]?.entries[0]?.hiddenItems).toEqual(["i1"]);
    expect(toggleItem(hidden, "experience", 0, "i1").sections[1]?.entries[0]?.hiddenItems).toEqual([]);
  });

  it("titre, inclusion et coordonnées (toujours dans l'ordre de la page Identité)", () => {
    const d = updateSection(toDraft(cv), "projects", { included: false, title: "Réalisations" });
    expect(d.sections[2]).toMatchObject({ included: false, title: "Réalisations" });
    expect(toggleContact(d, "city").contacts).toEqual(["email", "phone", "city"]);
    expect(toggleContact(toggleContact(d, "linkedin"), "email").contacts).toEqual(["phone", "linkedin"]);
  });
});

describe("modèle du CV", () => {
  it("est repris du CV enregistré et compte comme une modification", () => {
    const d = toDraft(cv);
    expect(d.template).toBe("ats_minimal");
    expect(sameDraft(d, { ...d, template: "modern" })).toBe(false);
  });

  it("range les rubriques dans l'ordre conseillé sans toucher à leur contenu", () => {
    const d = toDraft(cv);
    const ordered = applySectionOrder(d, JUNIOR_ORDER);
    expect(ordered.sections.map((s) => s.kind)).toEqual(JUNIOR_ORDER.filter((k) => d.sections.some((s) => s.kind === k)));
    for (const s of ordered.sections) expect(s).toEqual(d.sections.find((x) => x.kind === s.kind));
    expect(d.sections.map((s) => s.kind)).toEqual(cv.sections.map((s) => s.kind)); // brouillon d'origine intact
  });

  it("chaque modèle est décrit et l'ordre Junior couvre les sept rubriques", () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual([...CV_TEMPLATES]);
    expect(TEMPLATES[0]?.id).toBe(DEFAULT_TEMPLATE);
    expect([...JUNIOR_ORDER].sort()).toEqual([...CV_SECTION_KINDS].sort());
    expect(TEMPLATES.filter((t) => t.atsLevel === "caution").map((t) => t.id)).toEqual(["modern"]);
  });
});


describe("glisser-déposer", () => {
  it("déplace une rubrique ou une entrée à la position visée", () => {
    expect(moveTo(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveTo(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveTo(["a", "b"], 0, 5)).toEqual(["a", "b"]);
    expect(moveTo(["a", "b"], -1, 0)).toEqual(["a", "b"]);
    const d = toDraft(cv);
    expect(moveSectionTo(d, 2, 0).sections.map((s) => s.kind)).toEqual(["projects", "summary", "experience"]);
    expect(moveEntryTo(d, "experience", 1, 0).sections[1]?.entries.map((e) => e.sourceId)).toEqual(["x2", "x1"]);
  });
});
