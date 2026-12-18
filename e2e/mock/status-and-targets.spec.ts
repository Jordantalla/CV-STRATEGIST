import { test as base } from "@playwright/test";
import { expect, IpcErrorFor, section, test } from "./setup";

base("sans processus natif, l'interface explique comment lancer l'application", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Non disponible dans le navigateur : lancez l'application de bureau", { exact: false })).toBeVisible();
});

test("le canal natif est signalé comme connecté", async ({ page, backend }) => {
  await page.goto("/#/parametres");
  await expect(page.getByText("Connecté")).toBeVisible();
  await expect(page.getByText("CV Strategist 0.1.0")).toBeVisible();
  // En développement, React (StrictMode) exécute deux fois les effets.
  expect(backend.callsOf("app_info").length).toBeGreaterThanOrEqual(1);
});

test("objectifs : état vide, validation, création puis suppression", async ({ page }) => {
  await page.goto("/#/objectifs");
  const targets = page.getByRole("main");
  await expect(targets.getByText("Aucun objectif enregistré.")).toBeVisible();

  await targets.getByRole("button", { name: /ajouter/i }).click();
  await expect(targets.getByRole("alert")).toContainText("L'intitulé est obligatoire.");
  await expect(targets.getByLabel("Intitulé de l'objectif")).toHaveAttribute("aria-invalid", "true");

  await targets.getByLabel("Intitulé de l'objectif").fill("Analyste GRC junior");
  await targets.getByRole("button", { name: /ajouter/i }).click();
  await expect(targets.getByRole("alert")).toHaveCount(0);
  await expect(section(page, "Objectifs enregistrés").getByText("Analyste GRC junior")).toBeVisible();
  await expect(targets.getByLabel("Intitulé de l'objectif")).toHaveValue("");

  await targets.getByRole("button", { name: "Supprimer l'objectif Analyste GRC junior" }).click();
  await expect(targets.getByText("Aucun objectif enregistré.")).toBeVisible();
});

test("objectifs : une panne de stockage est expliquée sans détail technique", async ({ page, backend }) => {
  backend.on("job_target_list", IpcErrorFor({ kind: "storage" }));
  await page.goto("/#/objectifs");
  await expect(section(page, "Objectifs enregistrés").getByText("L'enregistrement a échoué. Vos données précédentes sont intactes ; réessayez.")).toBeVisible();
});
