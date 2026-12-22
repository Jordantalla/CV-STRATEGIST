import { defaultLayout } from "./layout";
import { describe, expect, it } from "vitest";
import type { Certification, Education, Experience, Language, Profile, Project, Skill } from "../../lib/ipc";
import type { ProfileData } from "../profile/gaps";
import {
  contactLines,
  educationPeriod,
  educationTitle,
  experiencePeriod,
  resolveCv,
  sourceIndex,
  sourcesFor,
  type CvDraft,
} from "./resolve";
import { withLanguage } from "./language";

const STAMP = { createdAt: "x", updatedAt: "x" };
const NO_CONTACTS = { email: null, phone: null, city: null, country: null, linkedin: null, github: null, portfolio: null, website: null };

const profile: Profile = {
  firstName: "Camille",
  lastName: "Exemple",
  headline: "Analyste GRC junior",
  currentStatus: null,
  field: null,
  careerObjective: null,
  careerSummary: "Présentation fictive.",
  soughtPositionTypes: null,
  mobility: null,
  availability: null,
  contacts: { ...NO_CONTACTS, email: "camille@example.org", phone: "+33 6 00 00 00 00", city: "Lyon", country: "France", linkedin: "https://linkedin.com/in/exemple/" },
  updatedAt: null,
};

const job: Experience = {
  id: "x1",
  kind: "job",
  title: "Technicien support",
  organization: "Société fictive",
  contractType: null,
  startDate: "2023-03",
  endDate: null,
  isCurrent: true,
  location: "Lyon",
  tools: "GLPI",
  items: [
    { id: "i1", kind: "mission", text: "Mission A" },
    { id: "i2", kind: "result", text: "Résultat B" },
  ],
  ...STAMP,
};
const lab: Experience = { ...job, id: "x2", kind: "personal_project", title: "Laboratoire", organization: null, tools: null, items: [] };
const master: Education = {
  id: "e1",
  institution: "École fictive",
  degree: "Master",
  specialty: "Cybersécurité",
  startDate: "2024",
  endDate: null,
  location: null,
  description: null,
  status: "in_progress",
  ...STAMP,
};
const cert: Certification = {
  id: "c1",
  name: "Certification fictive",
  issuer: "Organisme fictif",
  date: null,
  duration: null,
  credentialId: null,
  verificationUrl: null,
  status: "in_progress",
  ...STAMP,
};
const project: Project = {
  id: "p1",
  name: "Outil GRC",
  kind: "personal",
  status: "in_development",
  goal: "Objectif fictif.",
  context: null,
  description: null,
  technologies: "React",
  contributions: null,
  results: null,
  repoUrl: null,
  demoUrl: null,
  ...STAMP,
};
const skill: Skill = {
  id: "s1",
  name: "Analyse de risques",
  category: "business",
  declaredLevel: null,
  masteryStatus: "theoretical",
  usageContext: null,
  evidence: [],
  ...STAMP,
};
const english: Language = {
  id: "l1",
  name: "Anglais",
  overallLevel: "B2",
  listening: null,
  speaking: null,
  reading: null,
  writing: null,
  certification: null,
  ...STAMP,
};
const french: Language = { ...english, id: "l2", name: "Français", overallLevel: "native" };

const data: ProfileData = {
  profile,
  education: [master],
  experiences: [job, lab],
  skills: [skill],
  certifications: [cert],
  projects: [project],
  languages: [english, french],
};

const draft = (sections: Partial<Record<CvDraft["sections"][number]["kind"], { included?: boolean; title?: string; entries?: CvDraft["sections"][number]["entries"] }>>): CvDraft => ({
  title: "CV",
  targetId: null,
  template: "ats_minimal",
  language: "fr",
  layout: defaultLayout("ats_minimal"),
  texts: { headline: null, summary: null },
  contacts: ["email", "city", "country", "linkedin"],
  sections: (["summary", "experience", "education", "projects", "certifications", "skills", "languages"] as const).map((kind) => ({
    kind,
    title: sections[kind]?.title ?? kind,
    included: sections[kind]?.included ?? true,
    pageBreakBefore: false,
    entries: sections[kind]?.entries ?? [],
  })),
});

const e = (sourceType: CvDraft["sections"][number]["entries"][number]["sourceType"], sourceId: string, hiddenItems: string[] = []) => ({
  sourceType,
  sourceId,
  hiddenItems,
  itemTexts: [],
  titleText: null,
});

describe("sources proposées par rubrique", () => {
  it("place les projets saisis comme expériences dans « Projets », pas dans « Expériences »", () => {
    expect(sourcesFor("experience", data).map((s) => s.id)).toEqual(["x1"]);
    expect(sourcesFor("projects", data).map((s) => s.id)).toEqual(["p1", "x2"]);
    expect(sourcesFor("summary", data)).toEqual([]);
  });

  it("décrit chaque source sans rien embellir", () => {
    const [m] = sourcesFor("education", data);
    expect(m).toMatchObject({ label: "Master — Cybersécurité", detail: "École fictive · 2024 – en cours" });
    expect(sourcesFor("certifications", data)[0]?.detail).toBe("Organisme fictif · En cours");
    expect(sourcesFor("languages", data).map((s) => s.detail)).toEqual(["B2", "langue maternelle"]);
    expect(sourcesFor("experience", data)[0]?.items).toHaveLength(2);
  });

  it("indexe chaque source une seule fois", () => {
    expect([...sourceIndex(data).keys()].sort()).toEqual(
      ["certification:c1", "education:e1", "experience:x1", "experience:x2", "language:l1", "language:l2", "project:p1", "skill:s1"].sort(),
    );
  });
});

describe("périodes", () => {
  it("expériences", () => {
    expect(experiencePeriod(job)).toBe("mars 2023 – aujourd'hui");
    expect(experiencePeriod({ startDate: "2021", endDate: "2023", isCurrent: false })).toBe("2021 – 2023");
    expect(experiencePeriod({ startDate: null, endDate: null, isCurrent: true })).toBe("En cours");
    expect(experiencePeriod({ startDate: null, endDate: null, isCurrent: false })).toBe("");
  });

  it("une formation en cours ou interrompue n'est jamais présentée comme obtenue", () => {
    expect(educationPeriod({ startDate: null, endDate: null, status: "in_progress" })).toBe("En cours");
    expect(educationPeriod({ startDate: "2020", endDate: "2021", status: "interrupted" })).toBe("2020 – 2021 (interrompue)");
    expect(educationPeriod({ startDate: null, endDate: null, status: "interrupted" })).toBe("Interrompue");
    expect(educationPeriod({ startDate: "2020", endDate: "2022", status: "obtained" })).toBe("2020 – 2022");
    expect(educationPeriod({ startDate: null, endDate: "2025-10", status: "obtained" })).toBe("octobre 2025");
  });

  it("intitulé de formation : diplôme, spécialité, ou à défaut l'établissement", () => {
    expect(educationTitle({ degree: null, specialty: null, institution: "IAI" })).toBe("IAI");
    expect(educationTitle({ degree: "D".repeat(200), specialty: "S".repeat(150), institution: "X" })).toBe("D".repeat(200));
  });
});

describe("coordonnées", () => {
  it("n'affiche que les coordonnées choisies et renseignées, ville et pays réunis", () => {
    expect(contactLines(["email", "city", "country", "linkedin", "github"], profile.contacts)).toEqual([
      "camille@example.org",
      "Lyon, France",
      "linkedin.com/in/exemple",
    ]);
    expect(contactLines(["country"], profile.contacts)).toEqual(["France"]);
    expect(contactLines([], profile.contacts)).toEqual([]);
  });
});

describe("rendu du CV", () => {
  it("suit l'ordre, la sélection et les éléments masqués", () => {
    const d = draft({
      experience: { title: "Expérience", entries: [e("experience", "x1", ["i2"])] },
      projects: { included: false, entries: [e("project", "p1")] },
      education: { title: "Formation", entries: [e("education", "e1")] },
      certifications: { title: "Certifications", entries: [e("certification", "c1")] },
      skills: { title: "Compétences", entries: [e("skill", "s1")] },
      languages: { title: "Langues", entries: [e("language", "l2"), e("language", "l1")] },
    });
    const r = resolveCv(d, data);
    expect(r.person).toEqual({
      name: "Camille Exemple",
      headline: "Analyste GRC junior",
      contacts: ["camille@example.org", "Lyon, France", "linkedin.com/in/exemple"],
    });
    expect(r.sections.map((s) => s.title)).toEqual(["summary", "Expérience", "Formation", "Certifications", "Compétences", "Langues"]);
    expect(r.sections[1]).toEqual({
      kind: "entries",
      title: "Expérience",
      entries: [{ title: "Technicien support", org: "Société fictive", place: "Lyon", period: "mars 2023 – aujourd'hui", bullets: ["Mission A", "Outils : GLPI"] }],
    });
    expect(r.sections[2]).toMatchObject({ entries: [{ title: "Master — Cybersécurité", org: "École fictive", period: "2024 – en cours" }] });
    expect(r.sections[3]).toMatchObject({ entries: [{ title: "Certification fictive", period: "En cours" }] });
    expect(r.sections[5]).toEqual({ kind: "list", title: "Langues", items: ["Français — langue maternelle", "Anglais — B2"] });
  });

  it("omet les rubriques vides, la présentation absente et les sources supprimées", () => {
    const d = draft({ skills: { entries: [e("skill", "supprimée")] }, projects: { entries: [e("project", "p1")] } });
    const r = resolveCv(d, { ...data, profile: { ...profile, careerSummary: null } });
    expect(r.sections).toEqual([
      {
        kind: "entries",
        title: "projects",
        entries: [{ title: "Outil GRC", org: "Projet personnel", place: null, period: "En cours de développement", bullets: ["Objectif fictif.", "Technologies : React"] }],
      },
    ]);
  });

  it("un titre de rubrique vide reprend le nom de la rubrique", () => {
    const r = resolveCv(draft({ skills: { title: "  ", entries: [e("skill", "s1")] } }), data);
    expect(r.sections.at(-1)?.title).toBe("Compétences");
  });

  it("transmet le modèle choisi au rendu, sans changer le contenu", () => {
    const d = draft({ skills: { entries: [e("skill", "s1")] } });
    const ats = resolveCv(d, data);
    const modern = resolveCv({ ...d, template: "modern" }, data);
    expect([ats.template, modern.template]).toEqual(["ats_minimal", "modern"]);
    expect(modern.sections).toEqual(ats.sections);
  });
});

describe("mise en page", () => {
  it("transmet les réglages du CV et les sauts de page demandés", () => {
    const d = draft({});
    const layout = { ...d.layout, fontSize: 11, bodyFont: "serif" as const, spacing: "airy" as const };
    const sections = d.sections.map((s) => (s.kind === "summary" ? { ...s, pageBreakBefore: true } : s));
    const r = resolveCv({ ...d, layout, sections }, data);
    expect(r.layout).toEqual(layout);
    expect(r.sections.find((s) => s.title === "summary")?.breakBefore).toBe(true);
    expect(r.sections.filter((s) => s.breakBefore)).toHaveLength(1);
  });
});

describe("CV en anglais (L28, L29)", () => {
  const english = (): CvDraft => {
    const own = (text: string, base: string) => ({ text, base });
    const d = draft({
      experience: { title: "Professional Experience", entries: [{ ...e("experience", "x1", ["i2"]), titleText: own("IT Support Technician", "Technicien support") }] },
      education: { title: "Education", entries: [e("education", "e1")] },
      certifications: { title: "", entries: [e("certification", "c1")] },
      languages: { title: "Languages", entries: [{ ...e("language", "l2"), titleText: own("French", "Français") }, e("language", "l1")] },
      projects: { included: false },
    });
    return { ...d, language: "en" };
  };

  it("traduit les libellés fixes, jamais les textes de l'utilisateur", () => {
    const r = resolveCv(english(), data);
    expect(r.lang).toBe("en");
    const [, exp, edu, cert, lang] = r.sections;
    expect(exp).toMatchObject({ entries: [{ title: "IT Support Technician", period: "March 2023 – Present", bullets: ["Mission A", "Tools: GLPI"] }] });
    expect(edu).toMatchObject({ entries: [{ title: "Master — Cybersécurité", period: "2024 – in progress" }] });
    // Titre de rubrique vide : le titre par défaut, dans la langue du CV.
    expect(cert).toMatchObject({ title: "Certifications", entries: [{ title: "Certification fictive", period: "In progress" }] });
    expect(lang).toEqual({ kind: "list", title: "Languages", items: ["French — native", "Anglais — B2"] });
  });

  it("changer de langue change les titres par défaut, pas ceux que l'utilisateur a écrits", () => {
    const fr = { ...draft({ experience: { title: "Expérience professionnelle" }, skills: { title: "Savoir-faire" } }), language: "fr" as const };
    const en = withLanguage(fr, "en");
    expect(en.language).toBe("en");
    expect(en.sections.find((s) => s.kind === "experience")?.title).toBe("Professional Experience");
    expect(en.sections.find((s) => s.kind === "skills")?.title).toBe("Savoir-faire");
    expect(withLanguage(en, "fr").sections.find((s) => s.kind === "experience")?.title).toBe("Expérience professionnelle");
    expect(withLanguage(fr, "fr")).toBe(fr);
  });
});
