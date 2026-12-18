import { expect, IpcErrorFor, section, test } from "./setup";

test("clé d'API : enregistrement, la clé n'est jamais réaffichée", async ({ page, backend }) => {
  await page.goto("/#/parametres");
  const panel = section(page, /Clé d'API/);
  await expect(panel.getByText("Aucune clé enregistrée.")).toBeVisible();
  const field = panel.getByLabel("Clé d'API");
  await expect(field).toHaveAttribute("type", "password");
  await expect(panel.getByRole("button", { name: "Enregistrer la clé" })).toBeDisabled();

  await field.fill("sk-fictive-e2e-0123456789wxyz");
  await panel.getByRole("button", { name: "Enregistrer la clé" }).click();
  await expect(panel.getByText("Une clé est enregistrée (se termine par wxyz).")).toBeVisible();
  await expect(panel.getByLabel("Remplacer la clé")).toHaveValue("");
  await expect(page.locator("body")).not.toContainText("0123456789wxyz");
  expect(backend.callsOf("api_key_save")).toEqual([{ value: "sk-fictive-e2e-0123456789wxyz" }]);
});

test("clé d'API : saisie invalide refusée, texte conservé pour correction", async ({ page }) => {
  await page.goto("/#/parametres");
  const panel = section(page, /Clé d'API/);
  await panel.getByLabel("Clé d'API").fill("sk avec espaces");
  await panel.getByRole("button", { name: "Enregistrer la clé" }).click();
  await expect(panel.getByRole("status")).toContainText("ni espace ni retour à la ligne");
  await expect(panel.getByLabel("Clé d'API")).toHaveValue("sk avec espaces");
});

test("clé d'API : suppression avec confirmation, puis annulation possible", async ({ page, backend }) => {
  backend.on("api_key_status", () => ({ present: true, hint: "…abcd" }));
  await page.goto("/#/parametres");
  const panel = section(page, /Clé d'API/);
  await panel.getByRole("button", { name: "Supprimer la clé…" }).click();
  await panel.getByRole("button", { name: "Annuler" }).click();
  expect(backend.callsOf("api_key_delete")).toHaveLength(0);

  backend.on("api_key_delete", () => true);
  await panel.getByRole("button", { name: "Supprimer la clé…" }).click();
  await panel.getByRole("button", { name: "Supprimer la clé", exact: true }).click();
  await expect(panel.getByText("Aucune clé enregistrée.")).toBeVisible();
  await expect(panel.getByRole("status")).toContainText("Clé supprimée.");
});

test("clé d'API : coffre Windows inaccessible", async ({ page, backend }) => {
  backend.on("api_key_status", IpcErrorFor({ kind: "secret_store" }));
  await page.goto("/#/parametres");
  await expect(section(page, /Clé d'API/).getByText(/Gestionnaire d'identification Windows est inaccessible/)).toBeVisible();
});
