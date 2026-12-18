import { describe, expect, it } from "vitest";
import type { Education, Experience, Language, Profile, Skill } from "../../lib/ipc";
import { entityLabel, profileGaps, type ProfileData } from "./gaps";

const STAMP = { createdAt: "x", updatedAt: "x" };

const fullProfile: Profile = {
  firstName: "Camille",
  lastName: "Exemple",
  headline: "Analyste GRC junior",
  currentStatus: null,
  field: null,
  careerObjective: null,
  careerSummary: null,
  soughtPositionTypes: null,
  mobility: "Région fictive",
  availability: "Immédiate",
  contacts: { email: "camille@example.org", phone: "+33 6 00 00 00 00", city: "Ville fictive", country: null, linkedin: null, github: null, portfolio: null, website: null },
  updatedAt: null,
};

const education = (f: Partial<Education>): Education => ({
  id: "e1",
  institution: "École fictive",
  degree: "Master fictif",
  specialty: null,
  startDate: "2023",
  endDate: "2025",
  location: null,
  description: null,
  status: "obtained",
  ...STAMP,
  ...f,
});

const experience = (f: Partial<Experience>): Experience => ({
  id: "x1",
  kind: "job",
  title: "Analyste fictif",
  organization: "Société fictive",
  contractType: null,
  startDate: "2024-01",
  endDate: null,
  isCurrent: true,
  location: null,
  tools: null,
  items: [{ id: "i1", kind: "mission", text: "Mission fictive" }],
  ...STAMP,
  ...f,
});

const skill = (f: Partial<Skill>): Skill => ({
  id: "s1",
  name: "Analyse de risques",
  category: "business",
  declaredLevel: null,
  masteryStatus: "project",
  usageContext: null,
  evidence: [{ sourceType: "experience", sourceId: "x1" }],
  ...STAMP,
  ...f,
});

const language = (f: Partial<Language>): Language => ({
  id: "l1",
  name: "Anglais",
  overallLevel: "B2",
  listening: null,
  speaking: null,
  reading: null,
  writing: null,
  certification: null,
  ...STAMP,
  ...f,
});

const complete: ProfileData = {
  profile: fullProfile,
  education: [education({})],
  experiences: [experience({})],
  skills: [skill({})],
  certifications: [],
  projects: [],
  languages: [language({})],
};

describe("profileGaps", () => {
  it("un profil complet n'a rien à compléter (certifications et projets ne sont pas exigés)", () => {
    expect(profileGaps(complete)).toEqual([]);
  });

  it("profil vide : chaque rubrique essentielle est signalée, sans rien imposer d'autre", () => {
    const empty = { ...complete, profile: { ...fullProfile, firstName: null, contacts: { ...fullProfile.contacts, email: null } }, education: [], experiences: [], skills: [], languages: [] };
    const texts = profileGaps(empty).map((g) => `${g.rubric} ${g.text}`);
    expect(texts).toEqual([
      "identity Nom et prénom à indiquer.",
      "identity Adresse e-mail à indiquer.",
      "education Aucune formation enregistrée.",
      "experience Aucune expérience enregistrée.",
      "skill Aucune compétence enregistrée.",
      "language Aucune langue enregistrée (votre langue maternelle compte aussi).",
    ]);
  });

  it("formation : libellé et dates selon le statut", () => {
    const d = { ...complete, education: [education({ degree: null, endDate: null }), education({ id: "e2", status: "in_progress", startDate: null, endDate: null })] };
    expect(profileGaps(d).map((g) => [g.entityId, g.entity, g.text])).toEqual([
      ["e1", "École fictive", "Libellé exact du diplôme à indiquer."],
      ["e1", "École fictive", "Date d'obtention à indiquer."],
      ["e2", "Master fictif", "Date de début à indiquer."],
    ]);
  });

  it("expérience : organisation, dates, missions ; un projet personnel peut n'avoir aucune organisation", () => {
    const d = {
      ...complete,
      experiences: [
        experience({ organization: null, startDate: null, isCurrent: false, items: [] }),
        experience({ id: "x2", kind: "personal_project", organization: null }),
      ],
    };
    expect(profileGaps(d).map((g) => g.text)).toEqual([
      "Organisation à indiquer.",
      "Date de début à indiquer.",
      "Date de fin à indiquer, ou « en cours ».",
      "Missions ou réalisations à détailler.",
    ]);
  });

  it("compétence sans justificatif, langue sans niveau, certification obtenue sans date, projet sans description", () => {
    const d: ProfileData = {
      ...complete,
      skills: [skill({ evidence: [] })],
      languages: [language({ overallLevel: null }), language({ id: "l2", name: "Espagnol", overallLevel: null, reading: "A2" })],
      certifications: [{ id: "c1", name: "Certification fictive", issuer: null, date: null, duration: null, credentialId: null, verificationUrl: null, status: "obtained", ...STAMP }],
      projects: [{ id: "p1", name: "Projet fictif", kind: "personal", status: null, goal: null, context: null, description: null, technologies: null, contributions: null, results: null, repoUrl: null, demoUrl: null, ...STAMP }],
    };
    expect(profileGaps(d).map((g) => `${g.rubric}:${g.entity}`)).toEqual([
      "skill:Analyse de risques",
      "certification:Certification fictive",
      "project:Projet fictif",
      "language:Anglais",
    ]);
  });
});

describe("entityLabel", () => {
  it("retrouve l'intitulé d'une entrée, ou rien si elle n'existe plus", () => {
    expect(entityLabel(complete, "experience", "x1")).toBe("Analyste fictif — Société fictive");
    expect(entityLabel(complete, "language", "l1")).toBe("Anglais");
    expect(entityLabel(complete, "skill", "absent")).toBeNull();
    expect(entityLabel(complete, "identity", "1")).toBeNull();
  });
});
