import type { Page } from "@playwright/test";
import type { MockBackend } from "../support/mockBackend";
import { expect, fakeExperience, fakeProject } from "./setup";

/** Profil fictif et création d'un CV, partagés par les tests de l'éditeur. */
export const STAMP = { createdAt: "2026-12-16T10:00:00Z", updatedAt: "2026-12-16T10:00:00Z" };
export const JOB = "0193f000-0000-7000-9000-0000000000e1";
export const LAB = "0193f000-0000-7000-9000-0000000000e2";
export const PROJECT = "0193f000-0000-7000-9000-0000000000p1";
export const SKILL = "0193f000-0000-7000-9000-0000000000s1";
export const ITEM_A = "0193f000-0000-7000-9000-0000000000i1";
export const ITEM_B = "0193f000-0000-7000-9000-0000000000i2";

/** Profil fictif : une expérience, un projet saisi comme expérience, un projet, une compétence. */
export function fillProfile(backend: MockBackend) {
  backend.profile = {
    ...backend.profile,
    firstName: "Camille",
    lastName: "Exemple",
    headline: "Analyste GRC junior",
    careerSummary: "Présentation fictive.",
    contacts: { ...(backend.profile.contacts as object), email: "camille@example.org", city: "Lyon", github: "https://github.com/exemple" },
  };
  backend.experiences.push(
    fakeExperience({
      id: JOB,
      title: "Technicien support",
      organization: "Société fictive",
      items: [
        { id: ITEM_A, kind: "mission", text: "Mission fictive A" },
        { id: ITEM_B, kind: "result", text: "Résultat fictif B" },
      ],
    }),
    fakeExperience({ id: LAB, kind: "personal_project", title: "Laboratoire fictif" }),
  );
  backend.projects.push(fakeProject({ id: PROJECT, name: "Outil fictif" }));
  backend.skills.push({
    id: SKILL,
    name: "Analyse de risques",
    category: "business",
    declaredLevel: null,
    masteryStatus: "theoretical",
    usageContext: null,
    evidence: [],
    ...STAMP,
  });
}

export const rubric = (page: Page, name: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name }) });

export async function createCv(page: Page, start: "Tout le profil" | "Un CV vide" = "Tout le profil") {
  await page.goto("/#/cv");
  await page.getByLabel("Titre du CV").fill("CV Analyste GRC — Stage");
  await page.getByRole("radio", { name: new RegExp(start) }).check();
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "CV Analyste GRC — Stage" })).toBeVisible();
}

