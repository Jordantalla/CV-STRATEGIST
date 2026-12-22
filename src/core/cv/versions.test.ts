import { describe, expect, it } from "vitest";
import type { CvSaveInput } from "../../lib/ipc";
import { defaultLayout } from "./layout";
import type { Source } from "./resolve";
import { restoreVersion, suggestedLabel, versionDate } from "./versions";

const src = (type: Source["type"], id: string, items: string[] = []): [string, Source] => [
  `${type}:${id}`,
  { type, id, label: id, detail: null, items: items.map((i) => ({ id: i, text: i })) },
];

const state: CvSaveInput = {
  title: "CV",
  targetId: "objectif-supprime",
  template: "modern",
  language: "fr",
  layout: { ...defaultLayout("modern"), accent: "#7a2335" },
  texts: { headline: null, summary: null },
  contacts: ["email"],
  sections: [
    {
      kind: "experience",
      title: "Expérience",
      included: true,
      pageBreakBefore: true,
      entries: [
        { sourceType: "experience", sourceId: "x1", hiddenItems: ["i1", "i-supprime"], itemTexts: [], titleText: null },
        { sourceType: "experience", sourceId: "x-supprimee", hiddenItems: [], itemTexts: [], titleText: null },
      ],
    },
    { kind: "skills", title: "Compétences", included: false, pageBreakBefore: false, entries: [{ sourceType: "skill", sourceId: "s1", hiddenItems: [], itemTexts: [], titleText: null }] },
  ],
};

describe("restaurer une version", () => {
  it("reprend l'état figé et retire ce qui n'existe plus dans le profil", () => {
    const index = new Map([src("experience", "x1", ["i1", "i2"]), src("skill", "s1")]);
    const r = restoreVersion(state, index, new Set(["autre"]));
    expect(r.dropped).toBe(2); // une expérience supprimée + un élément détaillé supprimé
    expect(r.targetDropped).toBe(true);
    expect(r.draft.targetId).toBeNull();
    expect(r.draft.layout).toEqual(state.layout);
    expect(r.draft.sections[0]).toMatchObject({ pageBreakBefore: true, entries: [{ sourceId: "x1", hiddenItems: ["i1"], itemTexts: [], titleText: null }] });
    expect(r.draft.sections[1]).toMatchObject({ included: false, entries: [{ sourceId: "s1" }] });
    // L'état de la version n'est pas modifié.
    expect(state.sections[0]?.entries).toHaveLength(2);
  });

  it("rien à retirer quand le profil n'a pas changé", () => {
    const index = new Map([src("experience", "x1", ["i1", "i-supprime"]), src("experience", "x-supprimee"), src("skill", "s1")]);
    const r = restoreVersion(state, index, new Set(["objectif-supprime"]));
    expect(r).toMatchObject({ dropped: 0, targetDropped: false });
    expect(r.draft).toEqual(state);
  });

  it("date lisible et nom proposé", () => {
    expect(versionDate("2026-12-19T00:10:00.000Z")).toMatch(/^\d{1,2} décembre 2026 à \d\d:\d\d$/);
    expect(suggestedLabel("Assistant RSSI")).toBe("Pour Assistant RSSI");
    expect(suggestedLabel(null)).toBe("");
  });
});
