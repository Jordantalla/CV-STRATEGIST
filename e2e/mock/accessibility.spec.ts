import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, fakeExperience, fakeProject, section, test } from "./setup";

/** Règles WCAG 2.0 à 2.2, niveaux A et AA (cible du projet). */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return results.violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

const PAGES = [
  { route: "profil", ready: (p: Page) => p.getByLabel("Prénom") },
  { route: "profil/formations", ready: (p: Page) => p.getByText("Aucune formation enregistrée.") },
  { route: "profil/experiences", ready: (p: Page) => p.getByText("Aucune expérience enregistrée.") },
  { route: "profil/competences", ready: (p: Page) => p.getByText("Aucune compétence enregistrée.") },
  { route: "profil/certifications", ready: (p: Page) => p.getByText("Aucune certification enregistrée.") },
  { route: "profil/projets", ready: (p: Page) => p.getByText("Aucun projet enregistré.") },
  { route: "profil/langues", ready: (p: Page) => p.getByText("Aucune langue enregistrée.") },
  { route: "profil/a-completer", ready: (p: Page) => p.getByRole("heading", { level: 2, name: /Identité/ }) },
  { route: "objectifs", ready: (p: Page) => p.getByText("Aucun objectif enregistré.") },
  { route: "importer", ready: (p: Page) => p.getByRole("button", { name: "Importer un CV…" }) },
  { route: "cv", ready: (p: Page) => p.getByText("Aucun CV pour le moment.") },
  { route: "offres", ready: (p: Page) => p.getByText("Aucune offre enregistrée.") },
  { route: "parametres", ready: (p: Page) => p.getByText("Connecté") },
];

for (const { route, ready } of PAGES) {
  test(`aucune violation WCAG A/AA détectée automatiquement : page ${route}`, async ({ page, backend }) => {
    backend.on("api_key_status", () => ({ present: true, hint: "…abcd" }));
    await page.goto(`/#/${route}`);
    await expect(ready(page)).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}

test("aucune violation WCAG A/AA détectée automatiquement : écran d'un CV", async ({ page, backend }) => {
  backend.experiences.push(
    fakeExperience({ id: "0193f000-0000-7000-9000-0000000000e1", title: "Technicien fictif", items: [{ id: "0193f000-0000-7000-9000-0000000000i1", kind: "mission", text: "Mission fictive" }] }),
  );
  backend.profile = { ...backend.profile, firstName: "Camille", lastName: "Exemple" };
  await page.goto("/#/cv");
  await page.getByLabel("Titre du CV").fill("CV fictif");
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(page.getByRole("img", { name: "Page 1 de l'aperçu du CV" })).toBeVisible();
  await page.getByText("Éléments affichés : 1 sur 1").click();
  expect(await violations(page)).toEqual([]);

  // Une version enregistrée, affichée dans l'aperçu.
  const versions = section(page, "Versions enregistrées");
  await versions.getByLabel("Nom de la version").fill("Version fictive");
  await versions.getByRole("button", { name: "Enregistrer une version" }).click();
  await versions.getByRole("button", { name: "Afficher la version Version fictive" }).click();
  await expect(page.getByRole("button", { name: "Revenir au CV en cours" })).toBeVisible();
  expect(await violations(page)).toEqual([]);

  // Export réussi : message, actions sur le fichier, contrôle du fichier exporté.
  await page.getByRole("button", { name: "Exporter en PDF" }).click();
  await expect(page.getByRole("button", { name: "Afficher dans le dossier" })).toBeVisible();
  await expect(page.getByText(/Fichier exporté relu|n'a pas pu être relu/)).toBeVisible();
  expect(await violations(page)).toEqual([]);

  // État invalide : non enregistré, erreurs reliées aux champs.
  await page.getByLabel("Titre du CV").fill("");
  await expect(page.getByRole("alert").filter({ hasText: "Non enregistré" })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test("aucune violation WCAG A/AA détectée automatiquement (états d'erreur)", async ({ page }) => {
  await page.goto("/#/objectifs");
  await page.getByRole("button", { name: /ajouter/i }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  expect(await violations(page)).toEqual([]);

  await page.goto("/#/parametres");
  const key = section(page, /Clé d'API/);
  await key.getByLabel("Clé d'API").fill("sk avec espaces");
  await key.getByRole("button", { name: "Enregistrer la clé" }).click();
  await expect(key.getByRole("status")).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

/** Parcourt la page à la tabulation et renvoie les contrôles atteints, avec le focus vérifié visible. */
async function tabThrough(page: Page, max = 40) {
  const visited: string[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const label = (
        el.getAttribute("aria-label") ??
        (el as HTMLInputElement).labels?.[0]?.textContent ??
        el.textContent ??
        ""
      )
        .trim()
        .slice(0, 40);
      return { label: `${el.tagName} ${label}`, visible: s.outlineStyle !== "none" && s.outlineWidth !== "0px" };
    });
    if (focus === null) break;
    expect(focus.visible, `focus visible sur ${focus.label}`).toBe(true);
    if (visited.includes(focus.label)) break;
    visited.push(focus.label);
  }
  return visited;
}

test("clavier : lien d'évitement, menu, puis contenu, avec un focus toujours visible", async ({ page }) => {
  await page.goto("/#/objectifs");
  await expect(page.getByRole("heading", { level: 1, name: "Objectifs" })).toBeVisible();
  // Premier affichage : le focus reste au début du document.
  await expect(page.getByRole("heading", { level: 1, name: "Objectifs" })).not.toBeFocused();

  const visited = await tabThrough(page);
  expect(visited[0]).toMatch(/^A Aller au contenu/);
  expect(visited.slice(1, 7)).toEqual(["A Profil", "A Objectifs", "A Importer un CV", "A Mes CV", "A Offres", "A Paramètres"]);
  expect(visited).toContainEqual(expect.stringMatching(/Intitulé de l'objectif/));
  expect(visited.at(-1)).toMatch(/Ajouter/);
});

test("clavier : le lien d'évitement place le focus sur le contenu principal", async ({ page }) => {
  await page.goto("/#/parametres");
  await expect(page.getByRole("heading", { level: 1, name: "Paramètres" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeFocused();
  await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  // L'adresse n'a pas changé : on reste sur la même page.
  expect(new URL(page.url()).hash).toBe("#/parametres");
  await page.keyboard.press("Tab");
  // Premier contrôle de la page : la rubrique « Vos données ».
  await expect(page.getByRole("checkbox", { name: /Chiffrer la sauvegarde/ })).toBeFocused();
});

test("aucune violation WCAG A/AA : formulaires de formation et d'expérience ouverts, avec erreurs", async ({ page }) => {
  await page.goto("/#/profil/formations");
  await page.getByRole("button", { name: "Ajouter une formation" }).click();
  await page.getByRole("button", { name: "Enregistrer la formation" }).click();
  await expect(page.getByText("L'établissement est obligatoire.")).toBeVisible();
  expect(await violations(page)).toEqual([]);

  await page.getByRole("button", { name: "Annuler" }).click();
  await page.goto("/#/profil/experiences");
  await page.getByRole("button", { name: "Ajouter une expérience" }).click();
  await page.getByLabel("Type d'expérience").selectOption({ label: "Expérience professionnelle" });
  await page.getByRole("button", { name: "Ajouter un élément" }).click();
  await page.getByRole("button", { name: "Ajouter un élément" }).click();
  await page.getByRole("button", { name: "Enregistrer l'expérience" }).click();
  await expect(page.getByText("L'élément 1 est vide : écrivez son texte ou retirez-le.")).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test("aucune violation WCAG A/AA : formulaires de compétence, certification, projet et langue ouverts, avec erreurs", async ({ page, backend }) => {
  backend.projects.push(fakeProject({ id: "0193f000-0000-7000-9000-0000000000a1", name: "Projet fictif" }));
  await page.goto("/#/profil/competences");
  await page.getByRole("button", { name: "Ajouter une compétence" }).click();
  await page.getByRole("button", { name: "Enregistrer la compétence" }).click();
  await expect(page.getByText("Choisissez la catégorie de la compétence.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Projet fictif" })).toBeVisible();
  await page.getByLabel("Niveau déclaré").selectOption({ label: "Expert" });
  await page.getByRole("radio", { name: "Étudiée théoriquement" }).check();
  await expect(page.getByText(/perçu comme trompeur/)).toBeVisible();
  expect(await violations(page)).toEqual([]);

  for (const [route, add, submit, error] of [
    ["certifications", "Ajouter une certification", "Enregistrer la certification", "Indiquez le statut de la certification : obtenue, en cours ou prévue."],
    ["projets", "Ajouter un projet", "Enregistrer le projet", "Choisissez le type de projet : personnel ou académique."],
    ["langues", "Ajouter une langue", "Enregistrer la langue", "Indiquez la langue."],
  ] as const) {
    await page.getByRole("button", { name: "Annuler" }).click();
    await page.goto(`/#/profil/${route}`);
    await page.getByRole("button", { name: add }).click();
    await page.getByRole("button", { name: submit }).click();
    await expect(page.getByText(error)).toBeVisible();
    expect(await violations(page)).toEqual([]);
  }
});

test("aucune violation WCAG A/AA : écran de revue de l'import, avec erreurs et confirmation", async ({ page, backend }) => {
  backend.on("cv_import_pick", () => ({
    kind: "docx",
    fileName: "cv-fictif.docx",
    size: 9_000,
    paragraphs: [
      { text: "Zoé Martin", heading: 1, listItem: false },
      { text: "zoe.martin@example.org · Lille", heading: null, listItem: false },
      { text: "Expérience", heading: 2, listItem: false },
      { text: "Analyste — Société fictive | 2021 – 2023", heading: null, listItem: false },
      { text: "Suivi des risques.", heading: null, listItem: true },
      { text: "Formation", heading: 2, listItem: false },
      { text: "Master Fictif", heading: null, listItem: false },
      { text: "Compétences", heading: 2, listItem: false },
      { text: "Excel, SQL", heading: null, listItem: false },
      { text: "Langues", heading: 2, listItem: false },
      { text: "Anglais : B2", heading: null, listItem: false },
    ],
  }));
  await page.goto("/#/importer");
  await section(page, /Import d'un CV/).getByRole("button", { name: "Importer un CV…" }).click();
  await page.getByRole("button", { name: "Enregistrer dans mon profil" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "à corriger" })).toBeVisible();
  await page.getByText("Texte d'origine").first().click();
  expect(await violations(page)).toEqual([]);
  await page.getByRole("button", { name: "Abandonner l'import" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await violations(page)).toEqual([]);
});
