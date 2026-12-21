import { requestWindowClose } from "../support/mockBackend";
import { createCv, fillProfile } from "./cvHelpers";
import { expect, IpcErrorFor, section, test } from "./setup";

/** Fermeture de la fenêtre (L14) : rien n'est perdu sans que l'utilisateur le décide. */
test("sans modification : la fenêtre se ferme directement", async ({ page, backend }) => {
  await page.goto("/#/cv");
  await expect(page.getByRole("heading", { level: 1, name: "Mes CV" })).toBeVisible();
  await requestWindowClose(page);
  await expect.poll(() => backend.callsOf("app_close").length).toBe(1);
});

test("CV modifié à l'instant : enregistré, puis fermé", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  const before = backend.callsOf("cv_save").length;
  await section(page, "Informations générales").getByLabel("Titre du CV").fill("Titre de dernière seconde");
  await requestWindowClose(page);
  await expect.poll(() => backend.callsOf("app_close").length).toBe(1);
  const saves = backend.callsOf("cv_save");
  expect(saves.length).toBeGreaterThan(before);
  expect(JSON.stringify(saves.at(-1))).toContain("Titre de dernière seconde");
});

test("enregistrement impossible ou formulaire non enregistré : confirmation avant de fermer", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  backend.on("cv_save", IpcErrorFor({ kind: "storage" }));
  await section(page, "Informations générales").getByLabel("Titre du CV").fill("Titre refusé");
  await requestWindowClose(page);
  const dialog = page.getByRole("dialog", { name: "Fermer sans enregistrer ?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Rester sur la page" }).click();
  expect(backend.callsOf("app_close")).toHaveLength(0);
  await expect(section(page, "Informations générales").getByLabel("Titre du CV")).toHaveValue("Titre refusé");
  await requestWindowClose(page);
  await dialog.getByRole("button", { name: "Fermer sans enregistrer" }).click();
  await expect.poll(() => backend.callsOf("app_close").length).toBe(1);
});

test("profil modifié : confirmation avant de fermer", async ({ page, backend }) => {
  await page.goto("/#/profil");
  await page.getByLabel("Prénom").fill("Camille");
  await requestWindowClose(page);
  await expect(page.getByRole("dialog", { name: "Fermer sans enregistrer ?" })).toBeVisible();
  expect(backend.callsOf("app_close")).toHaveLength(0);
});
