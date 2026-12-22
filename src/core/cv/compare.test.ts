import { describe, expect, it } from "vitest";
import type { CvRenderData, CvSectionKind } from "../../lib/ipc";
import { changeCount, compareCv, type CvSide } from "./compare";

const entry = (title: string, bullets: string[], period = "2022 – 2023") => ({ title, org: "Société fictive", place: null, period, bullets });
const TITLES: Record<string, string> = { summary: "Présentation", experience: "Expériences", skills: "Compétences" };

function side(p: { kinds?: CvSectionKind[]; titles?: Partial<Record<CvSectionKind, string>>; summary?: string; jobs?: ReturnType<typeof entry>[]; skills?: string[]; font?: number; headline?: string | null; contacts?: string[]; breakSkills?: boolean } = {}): CvSide {
  const kinds = p.kinds ?? ["summary", "experience", "skills"];
  const title = (k: CvSectionKind) => p.titles?.[k] ?? TITLES[k] ?? k;
  const body: Record<string, CvRenderData["sections"][number]> = {
    summary: { kind: "text", title: title("summary"), text: p.summary ?? "Technicien support attentif." },
    experience: { kind: "entries", title: title("experience"), entries: p.jobs ?? [entry("Technicien support", ["Accueil", "Suivi des tickets"])] },
    skills: { kind: "list", title: title("skills"), items: p.skills ?? ["Excel", "Splunk"], ...(p.breakSkills ? { breakBefore: true } : {}) },
  };
  return {
    state: { template: "ats_minimal", sections: kinds.map((kind) => ({ kind, title: p.titles?.[kind] ?? "", included: true, pageBreakBefore: false, entries: [] })) },
    render: {
      lang: "fr", template: "ats_minimal",
      person: { name: "Camille Exemple", headline: p.headline === undefined ? "Technicien support" : p.headline, contacts: p.contacts ?? ["camille@example.org", "Lyon"] },
      layout: { fontSize: p.font ?? 10.5, marginMm: 18, accent: "#1f4e79", maxPages: 2 },
      sections: kinds.map((k) => body[k] as CvRenderData["sections"][number]),
    },
  };
}

describe("comparer deux états d'un CV", () => {
  it("identiques : rien à signaler", () => {
    const d = compareCv(side(), side());
    expect(d.same).toBe(true);
    expect(changeCount(d)).toBe(0);
  });

  it("en-tête et mise en page : avant et après, en clair", () => {
    const d = compareCv(side(), side({ headline: null, font: 11, contacts: ["Lyon", "camille@example.org", "+33 6 00 00 00 01"] }));
    expect(d.identity).toEqual([
      { change: "changed", label: "Intitulé", before: "Technicien support", after: "aucun" },
      { change: "added", label: "+33 6 00 00 00 01" },
      { change: "moved", label: "Ordre des coordonnées modifié" },
    ]);
    expect(d.layout).toEqual([{ change: "changed", label: "Taille du texte", before: "10,5 pt", after: "11 pt" }]);
  });

  it("rubriques ajoutées, retirées, déplacées, renommées", () => {
    const d = compareCv(side(), side({ kinds: ["experience", "summary"], titles: { experience: "Expériences professionnelles" } }));
    expect(d.sections.map((s) => [s.kind, s.status])).toEqual([["skills", "removed"], ["experience", "changed"]]);
    expect(d.sections[1]?.changes).toEqual([{ change: "changed", label: "Titre", before: "Expériences", after: "Expériences professionnelles" }]);
    expect(d.order).toEqual({ before: ["Présentation", "Expériences"], after: ["Expériences", "Présentation"] });
    expect(compareCv(side({ kinds: ["summary"] }), side()).sections.map((s) => s.status)).toEqual(["added", "added"]);
  });

  it("texte, liste et saut de page", () => {
    const d = compareCv(side(), side({ summary: "Analyste SOC.", skills: ["Splunk", "Python", "Excel"], breakSkills: true }));
    expect(d.sections.find((s) => s.kind === "summary")?.changes).toEqual([{ change: "changed", label: "Texte", before: "Technicien support attentif.", after: "Analyste SOC." }]);
    expect(d.sections.find((s) => s.kind === "skills")?.changes).toEqual([
      { change: "changed", label: "Saut de page avant la rubrique", before: "non", after: "oui" },
      { change: "added", label: "Python" },
      { change: "moved", label: "Ordre des éléments modifié" },
    ]);
  });

  it("entrées : ajoutée, retirée, modifiée ligne à ligne, ordre ; doublons comptés", () => {
    const before = [entry("Technicien support", ["Accueil", "Suivi des tickets", "Accueil"]), entry("Vendeur", [])];
    const after = [entry("Stage SOC", ["Alertes"]), entry("Technicien support", ["Suivi des tickets", "Inventaire", "Accueil"], "2022 – 2024")];
    const changes = compareCv(side({ jobs: before }), side({ jobs: after })).sections[0]?.changes;
    expect(changes).toEqual([
      { change: "removed", label: "Vendeur — Société fictive" },
      { change: "added", label: "Stage SOC — Société fictive" },
      {
        change: "changed",
        label: "Technicien support — Société fictive",
        details: [
          { change: "changed", label: "Dates", before: "2022 – 2023", after: "2022 – 2024" },
          { change: "removed", label: "Accueil" },
          { change: "added", label: "Inventaire" },
        ],
      },
    ]);
  });

  it("une rubrique cochée mais vide n'est pas affichée : elle ne compte pas", () => {
    const empty = side();
    empty.state.sections.push({ kind: "education", title: "", included: true, pageBreakBefore: false, entries: [] });
    expect(compareCv(side(), empty).same).toBe(true);
  });
});
