import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { createCv, fillProfile, rubric } from "./cvHelpers";
import { expect, IpcErrorFor, section, test } from "./setup";

/** Comparer des versions (L22) : depuis « Versions enregistrées ». */
async function save(page: Page, label: string) {
  const versions = section(page, "Versions enregistrées");
  await expect(page.getByText(/^(Enregistré à |Tout est enregistré)/)).toBeVisible();
  await versions.getByLabel("Nom de la version").fill(label);
  await versions.getByRole("button", { name: "Enregistrer une version" }).click();
  await expect(versions.getByRole("listitem").filter({ hasText: label })).toBeVisible();
}

test("version et CV en cours, puis deux versions : différences écrites en mots ; aucune différence ; fermer", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  await save(page, "Première");
  const versions = section(page, "Versions enregistrées");

  // Le CV change : mise en page, rubrique retirée, ligne masquée.
  await section(page, "Mise en page").getByLabel("Taille du texte").selectOption({ label: "11,5 pt" });
  await rubric(page, "Projets").getByRole("checkbox", { name: "Afficher la rubrique Projets sur ce CV" }).uncheck();
  const exp = rubric(page, "Expériences");
  await exp.getByText("Éléments affichés : 2 sur 2").click();
  await exp.getByRole("checkbox", { name: "Résultat fictif B" }).uncheck();

  await versions.getByRole("button", { name: "Comparer la version Première" }).click();
  const compare = page.getByRole("region", { name: "Comparer" });
  await expect(compare.getByRole("heading", { name: "Comparer" })).toBeFocused();
  await expect(compare.getByLabel("Avant")).toHaveValue(/./);
  await expect(compare.getByLabel("Après")).toHaveValue("");
  await expect(compare.getByText(/^3 différences de la version « Première » au CV en cours\.$/)).toBeVisible();
  await expect(compare.getByRole("listitem").filter({ hasText: "Modifié : Taille du texte" })).toContainText("avant : 10,5 pt, après : 11,5 pt");
  await expect(compare.getByRole("heading", { name: "Projets (rubrique retirée)" })).toBeVisible();
  await expect(compare.getByRole("listitem").filter({ hasText: /^Retiré : Résultat fictif B$/ })).toBeVisible();

  // Deux versions : la seconde fige l'état actuel.
  await save(page, "Seconde");
  const second = (await compare.getByLabel("Après").locator("option", { hasText: "Seconde" }).getAttribute("value")) ?? "";
  await compare.getByLabel("Après").selectOption(second);
  await expect(compare.getByText(/^3 différences de la version « Première » à la version « Seconde »\.$/)).toBeVisible();
  await compare.getByLabel("Avant").selectOption("");
  await expect(compare.getByText("Aucune différence visible entre le CV en cours et la version « Seconde ».")).toBeVisible();
  await compare.getByLabel("Avant").selectOption(second);
  await expect(compare.getByText("Choisissez deux états différents à comparer.")).toBeVisible();
  expect(backend.callsOf("cv_save").length).toBeGreaterThan(0);
  const saves = backend.callsOf("cv_save").length;

  await compare.getByRole("button", { name: "Fermer la comparaison" }).click();
  await expect(compare).toHaveCount(0);
  expect(backend.callsOf("cv_save")).toHaveLength(saves);
});

test("échec de lecture d'une version : expliqué ; lisible à trois largeurs sans défaut d'accessibilité", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  await save(page, "Une version au nom assez long pour passer à la ligne sur un petit écran");
  await section(page, "Mise en page").getByLabel("Taille du texte").selectOption({ label: "11,5 pt" });
  const versions = section(page, "Versions enregistrées");
  await versions.getByRole("button", { name: /^Comparer la version/ }).click();
  const compare = page.getByRole("region", { name: "Comparer" });
  await expect(compare.getByText(/^1 différence de/)).toBeVisible();
  for (const width of [1280, 900, 480]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `largeur ${width}`).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations, `largeur ${width}`).toEqual([]);
  }
  await compare.getByRole("button", { name: "Fermer la comparaison" }).click();
  backend.on("cv_version_get", IpcErrorFor({ kind: "storage" }));
  await versions.getByRole("button", { name: /^Comparer la version/ }).click();
  await expect(page.getByRole("region", { name: "Comparer" }).getByText(/stockage|enregistr|lire/i)).toBeVisible();
});
