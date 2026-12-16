import { statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { credentialTargets, expect, test } from "./realApp";

const section = (page: import("@playwright/test").Page, title: RegExp) =>
  page.locator("section").filter({ has: page.getByRole("heading", { level: 2, name: title }) });

// Base réelle de l'utilisateur : elle ne doit jamais être modifiée par ces tests.
const userDb = join(process.env.APPDATA ?? "", "com.cvstrategist.app", "cv-strategist.db");
const userDbBefore = existsSync(userDb) ? statSync(userDb).mtimeMs : null;

test.describe.configure({ mode: "serial" });

test("l'application démarre et le canal natif répond", async ({ app }) => {
  await expect(app.page.getByText("Connecté")).toBeVisible();
  await expect(app.page.getByText(/CV Strategist \d+\.\d+\.\d+/)).toBeVisible();
});

test("objectif : création persistée dans SQLite, puis suppression", async ({ app }) => {
  const { page } = app;
  const targets = section(page, /Stockage local/);
  await expect(targets.getByText("Aucun objectif enregistré.")).toBeVisible();
  await targets.getByRole("button", { name: "Ajouter" }).click();
  await expect(targets.getByRole("alert")).toHaveText("L'intitulé est obligatoire.");

  await targets.getByLabel("Intitulé de l'objectif").fill("Auditeur sécurité — test e2e");
  await targets.getByRole("button", { name: "Ajouter" }).click();
  await expect(targets.getByText("Auditeur sécurité — test e2e")).toBeVisible();

  await page.reload();
  await expect(section(page, /Stockage local/).getByText("Auditeur sécurité — test e2e")).toBeVisible();
  expect(existsSync(join(app.dataDir, "cv-strategist.db"))).toBe(true);

  await section(page, /Stockage local/).getByRole("button", { name: "Supprimer l'objectif Auditeur sécurité — test e2e" }).click();
  await expect(section(page, /Stockage local/).getByText("Aucun objectif enregistré.")).toBeVisible();
});

test("rendu Typst réel : aperçu SVG, puis débordement détecté", async ({ app }) => {
  const render = section(app.page, /Rendu Typst/);
  const firstPage = render.getByRole("img", { name: "Page 1 de l'aperçu du CV" });
  await expect(firstPage).toBeVisible();
  await expect(firstPage).toHaveAttribute("src", /^data:image\/svg\+xml/);
  await expect(render.getByText("Aucun problème de mise en page détecté.")).toBeVisible();

  await render.getByRole("slider").fill("14");
  await expect(render.getByText(/Le CV fait \d+ pages pour 1/)).toBeVisible();
  await render.getByRole("slider").fill("0");
  await expect(render.getByText("Aucun problème de mise en page détecté.")).toBeVisible();
});

test("relecture ATS du PDF réel : texte complet, ordonné, liens intacts", async ({ app }) => {
  const render = section(app.page, /Rendu Typst/);
  await render.getByRole("button", { name: "Relire le PDF comme un ATS" }).click();
  await expect(render.getByText(/Texte lisible : \d+ éléments retrouvés dans l'ordre, accents et liens intacts\./)).toBeVisible();
});

test("clé d'API : écrite dans le Gestionnaire d'identification, jamais réaffichée, puis supprimée", async ({ app }) => {
  const panel = section(app.page, /Clé d'API/);
  const target = `${app.secretNamespace}/ai-api-key`;
  await expect(panel.getByText("Aucune clé enregistrée.")).toBeVisible();

  await panel.getByLabel("Clé d'API").fill("sk-fictive-e2e-reel-0123456789qrst");
  await panel.getByRole("button", { name: "Enregistrer la clé" }).click();
  await expect(panel.getByText("Une clé est enregistrée (se termine par qrst).")).toBeVisible();
  await expect(app.page.locator("body")).not.toContainText("0123456789qrst");
  expect(credentialTargets()).toContain(target);

  await app.page.reload();
  await expect(section(app.page, /Clé d'API/).getByText("Une clé est enregistrée (se termine par qrst).")).toBeVisible();

  await section(app.page, /Clé d'API/).getByRole("button", { name: "Supprimer la clé…" }).click();
  await section(app.page, /Clé d'API/).getByRole("button", { name: "Supprimer la clé", exact: true }).click();
  await expect(section(app.page, /Clé d'API/).getByText("Aucune clé enregistrée.")).toBeVisible();
  expect(credentialTargets()).not.toContain(target);
});

test("les données réelles de l'utilisateur n'ont pas été touchées", () => {
  const after = existsSync(userDb) ? statSync(userDb).mtimeMs : null;
  expect(after).toBe(userDbBefore);
});
