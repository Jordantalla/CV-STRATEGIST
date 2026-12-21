import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { MockBackend } from "../support/mockBackend";
import { createCv, fillProfile, rubric } from "./cvHelpers";
import { bytes, expect, fixture, section, test } from "./setup";

/** Contrôle ATS de base (L12) : dans l'éditeur, sous l'aperçu. */
async function openReport(page: Page, backend: MockBackend) {
  fillProfile(backend);
  await createCv(page);
  return page.getByRole("region", { name: "Contrôle ATS" });
}

test("contrôle ATS : score de structure, problèmes classés, rubriques détectées, mention", async ({ page, backend }) => {
  const report = await openReport(page, backend);
  await expect(report.getByText(/ne peut pas garantir le passage de tous les ATS/)).toBeVisible();
  await expect(report.getByText("Non évalués : aucune offre choisie.")).toBeVisible();
  // Profil fictif : pas de téléphone, pas de formation, expérience sans date ; rien de bloquant.
  await expect(report.getByRole("heading", { name: /Problèmes bloquants/ })).toHaveCount(0);
  await expect(report.getByText("Aucun numéro de téléphone n'est affiché.")).toBeVisible();
  await expect(report.getByText(/Sans date dans « Expérience professionnelle » : « Technicien support »/)).toBeVisible();
  await expect(report.getByText(/La rubrique « Formation » est cochée mais vide/)).toHaveCount(0);
  await expect(report.getByText("Aucune formation n'apparaît sur le CV.")).toBeVisible();
  await expect(report.getByText(/^\d+ \/ 100$/)).toHaveCount(2);
  await expect(report.getByText(/Le texte extrait du PDF n'est pas encore contrôlé/)).toBeVisible();
  await report.getByText(/Rubriques détectées/).click();
  await expect(report.getByText("« Expérience professionnelle » — titre usuel, reconnu")).toBeVisible();
});

test("titre peu usuel : signalé, lien vers la rubrique, disparaît une fois corrigé", async ({ page, backend }) => {
  const report = await openReport(page, backend);
  const experiences = rubric(page, "Expériences");
  await experiences.getByLabel("Titre sur le CV").fill("Mon aventure");
  await expect(report.getByText(/Le titre « Mon aventure » n'est pas un titre usuel/)).toBeVisible();
  await report.getByRole("listitem").filter({ hasText: "n'est pas un titre usuel" }).getByRole("button", { name: "Aller à la rubrique Expériences" }).click();
  await expect(page.getByRole("heading", { level: 3, name: "Expériences" })).toBeFocused();
  await experiences.getByLabel("Titre sur le CV").fill("Expériences professionnelles");
  await expect(report.getByText(/n'est pas un titre usuel/)).toHaveCount(0);
});

test("modèle graphique et e-mail masqué : avertissement et problème bloquant", async ({ page, backend }) => {
  const report = await openReport(page, backend);
  await section(page, "Coordonnées affichées").getByRole("checkbox", { name: "Adresse e-mail" }).uncheck();
  await expect(report.getByRole("heading", { name: "Problèmes bloquants (1)" })).toBeVisible();
  await expect(report.getByText(/Aucune adresse e-mail n'est affichée/)).toBeVisible();
  await report.getByRole("listitem").filter({ hasText: "adresse e-mail" }).getByRole("button", { name: "Aller aux coordonnées affichées" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Coordonnées affichées" })).toBeFocused();
  await section(page, "Mise en page").getByRole("radio", { name: /Professionnel moderne/ }).check();
  await expect(report.getByText(/place les titres dans une marge/)).toBeVisible();
});

test("relecture du PDF : les écarts deviennent bloquants ; une modification rend la relecture caduque", async ({ page, backend }) => {
  // Le PDF de la fixture ne correspond pas au CV affiché : des passages manquent.
  backend.on("cv_pdf_bytes", () => bytes(fixture("cv-sample.pdf")));
  const report = await openReport(page, backend);
  await report.getByRole("button", { name: "Relire le PDF comme un ATS" }).click();
  await expect(report.getByText(/passage\(s\) mal lus dans le PDF/)).toBeVisible();
  await expect(report.getByText(/coordonnées, rubriques, titres, dates, mise en page, texte extrait/)).toBeVisible();
  await rubric(page, "Expériences").getByLabel("Titre sur le CV").fill("Expérience");
  await expect(report.getByText(/Le CV a changé depuis la dernière relecture/)).toBeVisible();
  await expect(report.getByText(/passage\(s\) mal lus dans le PDF/)).toHaveCount(0);
});

test("aucune violation WCAG A/AA : contrôle ATS avec problèmes", async ({ page, backend }) => {
  const report = await openReport(page, backend);
  await section(page, "Coordonnées affichées").getByRole("checkbox", { name: "Adresse e-mail" }).uncheck();
  await expect(report.getByRole("heading", { name: "Problèmes bloquants (1)" })).toBeVisible();
  await report.getByText(/Rubriques détectées/).click();
  const results = await new AxeBuilder({ page }).include("#ats-titre").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const all = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect([...results.violations, ...all.violations].map((v) => v.id)).toEqual([]);
});
