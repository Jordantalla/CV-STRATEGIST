import { describe, expect, it } from "vitest";
import type { CvRenderData, CvSaveInput, CvSectionKind } from "../../lib/ipc";
import type { ExtractionReport } from "./extraction";
import { auditCv, pairSections, PENALTY, type AuditInput } from "./structure";

type Draft = AuditInput["draft"];
const NOW = "2026-12";

const section = (kind: CvSectionKind, title = "", included = true): CvSaveInput["sections"][number] => ({ kind, title, included, pageBreakBefore: false, entries: [] });

const entry = (title: string, period: string) => ({ title, org: "Organisation fictive", place: null, period, bullets: [] });

/** CV fictif complet et bien construit : aucun problème attendu. */
function goodCv(): { draft: Draft; render: CvRenderData } {
  return {
    draft: {
      template: "ats_minimal",
      sections: [section("summary"), section("experience"), section("education"), section("skills"), section("languages")],
    },
    render: {
      lang: "fr",
      template: "ats_minimal",
      person: { name: "Camille Exemple", headline: "Analyste GRC junior", contacts: ["Lyon, France", "+33 6 00 00 00 01", "camille@example.org", "linkedin.com/in/exemple"] },
      layout: { fontSize: 10.5, marginMm: 18, accent: "#1f4e79", maxPages: 2 },
      sections: [
        { kind: "text", title: "Présentation", text: "Profil fictif." },
        { kind: "entries", title: "Expériences", entries: [entry("Stagiaire analyste", "février 2025 – juillet 2025"), entry("Technicien support", "2023 – 2024")] },
        { kind: "entries", title: "Formations", entries: [entry("Master fictif", "2023 – en cours"), entry("Licence fictive", "2020 – 2023")] },
        { kind: "list", title: "Compétences", items: ["ISO 27001", "EBIOS RM"] },
        { kind: "list", title: "Langues", items: ["Anglais — B2"] },
      ],
    },
  };
}

const rules = (input: AuditInput) => auditCv({ now: NOW, ...input }).findings.map((f) => f.rule);

describe("contrôles ATS de base", () => {
  it("un CV complet et classique n'a aucun problème : score 100", () => {
    const audit = auditCv({ ...goodCv(), now: NOW });
    expect(audit.findings).toEqual([]);
    expect(audit.score).toBe(100);
    expect(audit.sections.map((s) => [s.kind, s.shown, s.conventional])).toEqual([
      ["summary", true, true],
      ["experience", true, true],
      ["education", true, true],
      ["skills", true, true],
      ["languages", true, true],
    ]);
  });

  it("coordonnées : e-mail absent bloquant, téléphone et ville signalés, intitulé suggéré", () => {
    const cv = goodCv();
    cv.render.person = { name: "Camille Exemple", headline: null, contacts: ["linkedin.com/in/exemple"] };
    const audit = auditCv({ ...cv, now: NOW });
    expect(audit.findings.map((f) => [f.rule, f.severity])).toEqual([
      ["email_missing", "blocking"],
      ["phone_missing", "warning"],
      ["city_missing", "suggestion"],
      ["headline_missing", "suggestion"],
    ]);
    expect(audit.score).toBe(100 - PENALTY.blocking - PENALTY.warning - 2 * PENALTY.suggestion);
  });

  it("rubriques importantes : sans expérience ni projet bloquant ; projets seuls acceptés ; rubrique cochée mais vide", () => {
    const cv = goodCv();
    cv.render.sections = cv.render.sections.filter((s) => s.title !== "Expériences" && s.title !== "Compétences");
    expect(rules(cv)).toEqual(["experience_missing", "skills_missing"]);
    // Rubrique secondaire cochée mais vide : signalée une fois.
    cv.render.sections = cv.render.sections.filter((s) => s.title !== "Langues");
    expect(rules(cv)).toEqual(["experience_missing", "skills_missing", "section_empty"]);

    const junior = goodCv();
    junior.draft.sections = junior.draft.sections.map((s) => (s.kind === "experience" ? section("projects") : s));
    junior.render.sections = junior.render.sections.map((s) => (s.title === "Expériences" ? { ...s, title: "Projets" } : s));
    expect(rules(junior)).toEqual(["experience_only_projects"]);
  });

  it("titres : peu usuel ou en double signalés ; variantes usuelles acceptées", () => {
    const cv = goodCv();
    cv.draft.sections = cv.draft.sections.map((s) =>
      s.kind === "experience" ? { ...s, title: "Mon aventure" } : s.kind === "skills" ? { ...s, title: "COMPÉTENCES TECHNIQUES" } : s.kind === "languages" ? { ...s, title: "Formations" } : s,
    );
    cv.render.sections = cv.render.sections.map((s) =>
      s.title === "Expériences" ? { ...s, title: "Mon aventure" } : s.title === "Compétences" ? { ...s, title: "COMPÉTENCES TECHNIQUES" } : s.title === "Langues" ? { ...s, title: "Formations" } : s,
    );
    const audit = auditCv({ ...cv, now: NOW });
    expect(audit.findings.map((f) => [f.rule, f.section])).toEqual([
      ["title_unconventional", "experience"],
      ["title_unconventional", "languages"],
      ["title_duplicate", "languages"],
    ]);
    expect(audit.findings[0]?.action).toContain("« Expériences »");
  });

  it("dates : absentes, fin avant début, début futur, ordre antéchronologique", () => {
    const cv = goodCv();
    cv.render.sections[1] = {
      kind: "entries",
      title: "Expériences",
      entries: [entry("Ancien poste", "2018 – 2019"), entry("Sans date", ""), entry("Incohérent", "2024 – 2022"), entry("À venir", "mars 2027 – aujourd'hui"), entry("En cours", "septembre 2023 – aujourd'hui")],
    };
    const audit = auditCv({ ...cv, now: NOW });
    expect(audit.findings.map((f) => f.rule)).toEqual(["date_order", "date_missing", "date_future", "chronology"]);
    expect(audit.findings.find((f) => f.rule === "date_missing")?.message).toContain("« Sans date »");
  });

  it("une période « en cours » compte comme la plus récente", () => {
    const cv = goodCv();
    cv.render.sections[1] = { kind: "entries", title: "Expériences", entries: [entry("Actuel", "2021 – aujourd'hui"), entry("Précédent", "2019 – 2024")] };
    expect(rules(cv)).toEqual([]);
  });

  it("mise en page : modèle graphique, petite police, plus de deux pages", () => {
    const cv = goodCv();
    cv.draft.template = "modern";
    cv.render.layout.fontSize = 9.5;
    expect(rules({ ...cv, pageCount: 3 })).toEqual(["template_caution", "too_long", "font_small"]);
  });

  it("texte extrait : passages perdus ou en désordre bloquants, liens signalés ; relecture absente non comptée", () => {
    const report: ExtractionReport = {
      pageCount: 1,
      extractedText: "Camille Exemple …",
      checked: 40,
      missing: [{ kind: "text", text: "Profil fictif." }],
      outOfOrder: [{ kind: "section_title", text: "Formations" }],
      accentsAltered: [],
      spacingAltered: [],
      linksMissing: ["camille@example.org"],
      contactsOnFirstPage: { email: true, phone: true },
      ok: false,
    };
    const audit = auditCv({ ...goodCv(), extraction: report, now: NOW });
    expect(audit.findings.map((f) => f.rule)).toEqual(["text_lost", "text_order", "links"]);
    expect(audit.textChecked).toBe(true);
    expect(auditCv({ ...goodCv(), now: NOW }).textChecked).toBe(false);
  });

  it("le score ne descend pas sous 0", () => {
    const cv = goodCv();
    cv.render.person = { name: "", headline: null, contacts: [] };
    cv.render.sections = [];
    expect(auditCv({ ...cv, now: NOW }).score).toBe(0);
  });

  it("association rubriques / sections rendues, même avec des titres identiques", () => {
    const draft: Draft = { template: "ats_minimal", sections: [section("experience", "Parcours"), section("projects", "Parcours"), section("skills", "", false)] };
    const render = goodCv().render;
    render.sections = [{ kind: "entries", title: "Parcours", entries: [entry("Projet", "2024")] }];
    expect(pairSections(draft, render).map((p) => [p.kind, p.rendered !== null])).toEqual([
      ["experience", true],
      ["projects", false],
    ]);
  });
});
