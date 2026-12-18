import type { Page } from "@playwright/test";
import type { MockBackend } from "../support/mockBackend";
import { expect, fakeExperience, fakeProject, section, test } from "./setup";

const STAMP = { createdAt: "2026-12-16T10:00:00Z", updatedAt: "2026-12-16T10:00:00Z" };
const JOB = "0193f000-0000-7000-9000-0000000000e1";
const LAB = "0193f000-0000-7000-9000-0000000000e2";
const PROJECT = "0193f000-0000-7000-9000-0000000000p1";
const SKILL = "0193f000-0000-7000-9000-0000000000s1";
const ITEM_A = "0193f000-0000-7000-9000-0000000000i1";
const ITEM_B = "0193f000-0000-7000-9000-0000000000i2";

/** Profil fictif : une expérience, un projet saisi comme expérience, un projet, une compétence. */
function fillProfile(backend: MockBackend) {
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

const rubric = (page: Page, name: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name }) });

async function createCv(page: Page, start: "Tout le profil" | "Un CV vide" = "Tout le profil") {
  await page.goto("/#/cv");
  await page.getByLabel("Titre du CV").fill("CV Analyste GRC — Stage");
  await page.getByRole("radio", { name: new RegExp(start) }).check();
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "CV Analyste GRC — Stage" })).toBeVisible();
}

test("créer un CV à partir de tout le profil : chaque entrée est dans sa rubrique, l'aperçu s'affiche", async ({ page, backend }) => {
  fillProfile(backend);
  await page.goto("/#/cv");
  await expect(page.getByText("Aucun CV pour le moment.")).toBeVisible();
  await createCv(page);

  await expect(page.getByRole("navigation", { name: /principal/i }).getByRole("link", { name: "Mes CV" })).toHaveAttribute("aria-current", "true");
  await expect(rubric(page, "Expériences").getByRole("list", { name: "Expériences sur ce CV" }).getByRole("listitem")).toHaveCount(1);
  // Le projet saisi comme expérience est proposé dans « Projets » (D-021).
  await expect(rubric(page, "Projets").getByRole("list", { name: "Projets sur ce CV" })).toContainText("Laboratoire fictif");
  await expect(page.getByRole("img", { name: "Page 1 de l'aperçu du CV" })).toBeVisible();

  const data = (backend.callsOf("cv_preview").at(-1) as { data: { person: unknown; sections: Array<{ title: string }> } }).data;
  expect(data.person).toEqual({ name: "Camille Exemple", headline: "Analyste GRC junior", contacts: ["camille@example.org", "Lyon"] });
  expect(data.sections.map((s) => s.title)).toEqual(["Profil", "Expérience professionnelle", "Projets", "Compétences"]);

  await page.getByRole("link", { name: "Tous mes CV" }).click();
  await expect(page.getByRole("link", { name: "CV Analyste GRC — Stage" })).toBeVisible();
});

test("choisir les rubriques, les entrées, les éléments et les coordonnées, puis enregistrer", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);

  // Coordonnées : GitHub ajouté, ville retirée.
  const contacts = section(page, "Coordonnées affichées");
  await contacts.getByRole("checkbox", { name: "GitHub" }).check();
  await contacts.getByRole("checkbox", { name: "Ville" }).uncheck();

  // Élément masqué, puis expérience retirée et rajoutée.
  const exp = rubric(page, "Expériences");
  await exp.getByText("Éléments affichés : 2 sur 2").click();
  await exp.getByRole("checkbox", { name: "Résultat fictif B" }).uncheck();
  await expect(exp.getByText("Éléments affichés : 1 sur 2")).toBeVisible();

  const skills = rubric(page, "Compétences");
  await skills.getByRole("button", { name: "Retirer Analyse de risques du CV" }).click();
  await expect(skills.getByRole("heading", { level: 4, name: "Sur ce CV (0)" })).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "« Analyse de risques » retiré du CV." })).toBeAttached();
  await skills.getByRole("button", { name: "Ajouter Analyse de risques au CV" }).click();
  await expect(skills.getByRole("heading", { level: 4, name: "Sur ce CV (1)" })).toBeVisible();

  // Rubriques : Projets masqués, Compétences remontées d'un cran, titre modifié.
  await rubric(page, "Projets").getByRole("checkbox", { name: "Afficher la rubrique Projets sur ce CV" }).uncheck();
  await skills.getByRole("button", { name: "Monter la rubrique Compétences" }).click();
  await expect(page.getByRole("button", { name: "Monter la rubrique Compétences" })).toBeFocused();
  await rubric(page, "Compétences").getByLabel("Titre sur le CV").fill("Savoir-faire");
  // En tête de liste, « Monter » ne fait rien et reste focalisable.
  await page.getByRole("button", { name: "Monter la rubrique Présentation" }).press("Enter");
  await expect(page.getByRole("button", { name: "Monter la rubrique Présentation" })).toHaveAttribute("aria-disabled", "true");

  await expect(page.getByText("Modifications non enregistrées.")).toBeVisible();
  await page.getByRole("button", { name: "Enregistrer le CV" }).click();
  await expect(page.getByText("Tout est enregistré.")).toBeVisible();

  const input = (backend.callsOf("cv_save").at(-1) as { input: { contacts: string[]; sections: Array<{ kind: string; title: string; included: boolean; entries: Array<{ hiddenItems: string[] }> }> } }).input;
  expect(input.contacts).toEqual(["email", "phone", "linkedin", "github"]);
  expect(input.sections.map((s) => s.kind)).toEqual(["summary", "experience", "education", "projects", "skills", "certifications", "languages"]);
  const byKind = Object.fromEntries(input.sections.map((s) => [s.kind, s]));
  expect(byKind.projects?.included).toBe(false);
  expect(byKind.skills?.title).toBe("Savoir-faire");
  expect(byKind.experience?.entries[0]?.hiddenItems).toEqual([ITEM_B]);

  // L'aperçu suit : Projets absents, Compétences renommées, ville absente.
  const data = (backend.callsOf("cv_preview").at(-1) as { data: { person: { contacts: string[] }; sections: Array<{ title: string }> } }).data;
  expect(data.person.contacts).toEqual(["camille@example.org", "github.com/exemple"]);
  expect(data.sections.map((s) => s.title)).not.toContain("Projets");
  expect(data.sections.map((s) => s.title)).toContain("Savoir-faire");
});

test("quitter le CV avec des modifications non enregistrées demande confirmation ; « Annuler les modifications » revient à l'état enregistré", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  await section(page, "Coordonnées affichées").getByRole("checkbox", { name: "GitHub" }).check();
  await page.getByRole("link", { name: "Profil", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Quitter sans enregistrer ?" })).toBeVisible();
  await page.getByRole("button", { name: "Rester sur la page" }).click();

  await page.getByRole("button", { name: "Annuler les modifications" }).click();
  await expect(section(page, "Coordonnées affichées").getByRole("checkbox", { name: "GitHub" })).not.toBeChecked();
  await expect(page.getByText("Tout est enregistré.")).toBeVisible();
  await page.getByRole("link", { name: "Profil", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profil" })).toBeVisible();
});

test("titres obligatoires : CV et rubriques ; un CV vide propose d'ajouter depuis le profil", async ({ page, backend }) => {
  fillProfile(backend);
  await page.goto("/#/cv");
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(page.getByText("Donnez un titre à ce CV, pour le retrouver")).toBeVisible();
  expect(backend.callsOf("cv_create")).toHaveLength(0);

  await createCv(page, "Un CV vide");
  const exp = rubric(page, "Expériences");
  await expect(exp.getByText("Aucune entrée choisie : la rubrique ne s'affichera pas.")).toBeVisible();
  await expect(rubric(page, "Formations").getByRole("link", { name: "Ajouter dans Formations" })).toHaveAttribute("href", "#/profil/formations");
  await exp.getByRole("button", { name: "Ajouter Technicien support — Société fictive au CV" }).click();

  await exp.getByLabel("Titre sur le CV").fill("  ");
  await page.getByRole("button", { name: "Enregistrer le CV" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "corrigez les champs signalés" })).toBeVisible();
  await expect(exp.getByText("Donnez un titre à cette rubrique.")).toBeVisible();
  expect(backend.callsOf("cv_save")).toHaveLength(0);
});

test("l'objectif choisi propose le titre ; supprimer un CV demande confirmation", async ({ page, backend }) => {
  fillProfile(backend);
  await page.goto("/#/objectifs");
  await page.getByLabel("Intitulé de l'objectif").fill("Assistant RSSI");
  await page.getByRole("button", { name: "Ajouter" }).click();
  await page.goto("/#/cv");
  await page.getByLabel("Objectif visé").selectOption({ label: "Assistant RSSI" });
  await expect(page.getByLabel("Titre du CV")).toHaveValue("CV Assistant RSSI");
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "CV Assistant RSSI" })).toBeVisible();

  await page.getByRole("link", { name: "Tous mes CV" }).click();
  await expect(page.getByText("Objectif : Assistant RSSI")).toBeVisible();
  await page.getByRole("button", { name: "Supprimer le CV CV Assistant RSSI" }).click();
  const dialog = page.getByRole("dialog", { name: "Supprimer ce CV ?" });
  await expect(dialog).toContainText("Votre profil n'est pas modifié.");
  await dialog.getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Aucun CV pour le moment.")).toBeVisible();
});

test("sans nom dans le profil, l'aperçu explique quoi faire ; un CV inexistant est signalé", async ({ page }) => {
  await createCv(page);
  await expect(page.getByText("Votre nom n'est pas renseigné")).toBeVisible();
  await expect(page.getByRole("link", { name: "Indiquez-le dans Identité" })).toHaveAttribute("href", "#/profil");

  await page.goto("/#/cv/0193f000-0000-7000-a000-999999999999");
  await expect(page.getByRole("heading", { level: 1, name: "CV introuvable" })).toBeVisible();
});

test("modèles : Junior à la création range formation et projets d'abord ; Moderne avertit ; le choix est enregistré", async ({ page, backend }) => {
  fillProfile(backend);
  await page.goto("/#/cv");
  await expect(page.getByRole("radio", { name: "ATS minimaliste (recommandé)" })).toBeChecked();
  await page.getByLabel("Titre du CV").fill("CV Junior");
  await page.getByRole("radio", { name: "Étudiant / Junior" }).check();
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "CV Junior" })).toBeVisible();

  const rubrics = page.getByRole("list", { name: "Rubriques du CV" }).getByRole("heading", { level: 3 });
  await expect(rubrics).toHaveText(["Présentation", "Formations", "Projets", "Expériences", "Compétences", "Certifications", "Langues"]);
  await expect(page.getByRole("radio", { name: "Étudiant / Junior" })).toBeChecked();
  const lastPreview = () => (backend.callsOf("cv_preview").at(-1) as { data: { template: string } }).data.template;
  await expect.poll(lastPreview).toBe("junior");

  // Ordre conseillé : proposé seulement quand l'ordre s'en écarte.
  const arrange = page.getByRole("button", { name: "Ranger les rubriques dans cet ordre" });
  await expect(arrange).toHaveCount(0);
  await page.getByRole("list", { name: "Rubriques du CV" }).getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name: "Formations" }) }).first().getByRole("button", { name: "Descendre" }).first().click();
  await expect(arrange).toBeVisible();
  await arrange.click();
  await expect(rubrics.nth(1)).toHaveText("Formations");
  await expect(page.getByRole("status").filter({ hasText: "ordre conseillé" })).toHaveCount(1);

  // Moderne : avertissement de compatibilité, aperçu mis à jour, puis enregistrement.
  const warning = page.getByText(/certains plus anciens peuvent mélanger l'ordre du texte/);
  await expect(warning).toHaveCount(0);
  await page.getByRole("radio", { name: "Professionnel moderne" }).check();
  await expect(warning).toBeVisible();
  await expect.poll(lastPreview).toBe("modern");
  await expect(arrange).toHaveCount(0); // Moderne ne conseille aucun ordre
  await page.getByRole("button", { name: "Enregistrer le CV" }).click();
  await expect(page.getByText("Tout est enregistré.")).toBeVisible();
  expect((backend.callsOf("cv_save").at(-1) as { input: { template: string } }).input.template).toBe("modern");

  await page.getByRole("link", { name: "Tous mes CV" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "CV Junior" })).toContainText("Professionnel moderne");
});
