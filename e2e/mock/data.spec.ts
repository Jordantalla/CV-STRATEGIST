import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, IpcErrorFor, section, test } from "./setup";

/** Sauvegarde, restauration, export JSON et suppression des données (L13). */
const INFO = {
  createdAt: "2026-12-20T09:30:00Z",
  appVersion: "0.1.0",
  counts: { experiences: 3, education: 1, certifications: 0, projects: 0, skills: 6, languages: 0, targets: 0, offers: 0, cvs: 2, versions: 0, applications: 0 },
};
const PASS = "phrase de passe fictive";

async function openData(page: Page) {
  await page.goto("/#/parametres");
  return section(page, "Vos données");
}

test("sauvegarde : simple, annulée, puis chiffrée avec contrôle de la phrase de passe", async ({ page, backend }) => {
  const data = await openData(page);
  const save = data.getByRole("button", { name: "Enregistrer une sauvegarde…" });
  await save.click();
  await expect(data.getByText("Sauvegarde annulée : aucun fichier enregistré.")).toBeVisible();

  backend.on("backup_create", () => ({ saved: true, fileName: "Sauvegarde fictive.cvsbackup" }));
  await data.getByRole("checkbox", { name: /Chiffrer la sauvegarde/ }).check();
  await expect(data.getByText(/si vous la perdez, la sauvegarde sera définitivement illisible/)).toBeVisible();
  await data.getByLabel("Phrase de passe", { exact: true }).fill("courte");
  await save.click();
  await expect(data.getByText("Choisissez une phrase d'au moins 12 caractères.")).toBeVisible();
  await data.getByLabel("Phrase de passe", { exact: true }).fill(PASS);
  await data.getByLabel("Répéter la phrase de passe").fill("autre phrase fictive");
  await expect(data.getByText("Les deux phrases de passe sont différentes.")).toBeVisible();
  expect(backend.callsOf("backup_create")).toHaveLength(1);

  await data.getByLabel("Répéter la phrase de passe").fill(PASS);
  await save.click();
  await expect(data.getByText("Sauvegarde chiffrée enregistrée : Sauvegarde fictive.cvsbackup")).toBeVisible();
  await expect(data.getByLabel("Phrase de passe", { exact: true })).toHaveValue("");
  expect(backend.callsOf("backup_create")).toHaveLength(2);
});

test("restauration : contenu montré, annulation sans effet, puis confirmation", async ({ page, backend }) => {
  backend.on("backup_pick", () => ({ kind: "picked", fileName: "Sauvegarde fictive.cvsbackup", encrypted: false }));
  backend.on("backup_check", () => INFO);
  backend.on("backup_restore", () => null);
  const data = await openData(page);
  const pick = data.getByRole("button", { name: "Choisir une sauvegarde…" });
  const dialog = page.getByRole("dialog");
  await pick.click();
  await expect(dialog.getByText(/20 décembre 2026/)).toBeVisible();
  await expect(dialog.getByText(/2 CV, 3 expériences, 1 formation, 6 compétences\./)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Annuler" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(data.getByText("Restauration annulée : vos données n'ont pas changé.")).toBeVisible();
  expect(backend.callsOf("backup_restore")).toHaveLength(0);
  await expect.poll(() => backend.callsOf("backup_cancel").length).toBeGreaterThan(0);

  await pick.click();
  await dialog.getByRole("button", { name: "Remplacer mes données" }).click();
  await expect(data.getByText(/Données restaurées/)).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(backend.callsOf("backup_restore")).toHaveLength(1);
});

test("restauration chiffrée : mauvaise phrase de passe expliquée, puis acceptée", async ({ page, backend }) => {
  backend.on("backup_pick", () => ({ kind: "picked", fileName: "Sauvegarde fictive.cvsbackup", encrypted: true }));
  backend.on("backup_check", IpcErrorFor({ kind: "validation", field: "backup", code: "passphrase" }));
  const data = await openData(page);
  await data.getByRole("button", { name: "Choisir une sauvegarde…" }).click();
  const dialog = page.getByRole("dialog", { name: "Sauvegarde chiffrée" });
  await dialog.getByRole("button", { name: "Déchiffrer et vérifier" }).click();
  await expect(dialog.getByText("Saisissez la phrase de passe de cette sauvegarde.")).toBeVisible();
  await dialog.getByLabel("Phrase de passe").fill("mauvaise phrase");
  await page.keyboard.press("Enter");
  await expect(dialog.getByText(/Phrase de passe incorrecte/)).toBeVisible();
  backend.on("backup_check", () => INFO);
  await dialog.getByLabel("Phrase de passe").fill(PASS);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Remplacer toutes vos données ?" })).toBeVisible();
});

test("restauration : fichier endommagé, version trop récente et échec expliqués", async ({ page, backend }) => {
  backend.on("backup_pick", () => ({ kind: "picked", fileName: "x.cvsbackup", encrypted: false }));
  backend.on("backup_check", IpcErrorFor({ kind: "validation", field: "backup", code: "damaged" }));
  const data = await openData(page);
  const pick = data.getByRole("button", { name: "Choisir une sauvegarde…" });
  await pick.click();
  await expect(data.getByText(/endommagée ou a été modifiée.*Vos données actuelles sont intactes/)).toBeVisible();
  backend.on("backup_check", IpcErrorFor({ kind: "validation", field: "backup", code: "too_new" }));
  await pick.click();
  await expect(data.getByText(/version plus récente de CV Strategist/)).toBeVisible();
  backend.on("backup_check", () => INFO);
  backend.on("backup_restore", IpcErrorFor({ kind: "storage" }));
  await pick.click();
  await page.getByRole("dialog").getByRole("button", { name: "Remplacer mes données" }).click();
  await expect(data.getByText(/La restauration a échoué. Vos données précédentes ont été conservées/)).toBeVisible();
});

test("export JSON : annulé puis enregistré", async ({ page, backend }) => {
  const data = await openData(page);
  await data.getByRole("button", { name: "Exporter en JSON…" }).click();
  await expect(data.getByText("Export annulé : aucun fichier enregistré.")).toBeVisible();
  backend.on("data_export_json", () => ({ saved: true, fileName: "Données fictives.json" }));
  await data.getByRole("button", { name: "Exporter en JSON…" }).click();
  await expect(data.getByText("Données exportées : Données fictives.json")).toBeVisible();
});

test("suppression totale : mot exigé, panneaux relus, coffre muet signalé", async ({ page, backend }) => {
  backend.on("data_delete_all", () => ({ apiKeyCleared: true }));
  const data = await openData(page);
  const open = data.getByRole("button", { name: "Supprimer toutes mes données…" });
  const dialog = page.getByRole("dialog");
  await open.click();
  await dialog.getByLabel(/saisissez SUPPRIMER/).fill("supprimer");
  await dialog.getByRole("button", { name: "Tout supprimer" }).click();
  await expect(dialog.getByText("Saisissez SUPPRIMER en majuscules pour confirmer.")).toBeVisible();
  expect(backend.callsOf("data_delete_all")).toHaveLength(0);
  const reads = backend.callsOf("demo_status").length;
  await page.evaluate(() => localStorage.setItem("cv-strategist.parcours", JSON.stringify({ offerId: "o1", marks: {} })));
  await dialog.getByLabel(/saisissez SUPPRIMER/).fill("SUPPRIMER");
  await dialog.getByRole("button", { name: "Tout supprimer" }).click();
  await expect(data.getByText(/Toutes vos données ont été supprimées/)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("cv-strategist.parcours"))).toBeNull();
  await expect.poll(() => backend.callsOf("demo_status").length).toBeGreaterThan(reads);

  backend.on("data_delete_all", () => ({ apiKeyCleared: false }));
  await open.click();
  await dialog.getByLabel(/saisissez SUPPRIMER/).fill("SUPPRIMER");
  await page.keyboard.press("Enter");
  await expect(data.getByText(/sera effacée au prochain démarrage/)).toBeVisible();
});

test("aucune violation WCAG A/AA : données, phrase de passe en erreur et confirmations", async ({ page, backend }) => {
  backend.on("backup_pick", () => ({ kind: "picked", fileName: "Sauvegarde fictive.cvsbackup", encrypted: false }));
  backend.on("backup_check", () => INFO);
  const data = await openData(page);
  const violations = async () =>
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id);
  await data.getByRole("checkbox", { name: /Chiffrer la sauvegarde/ }).check();
  await data.getByRole("button", { name: "Enregistrer une sauvegarde…" }).click();
  await expect(data.getByText("Choisissez une phrase d'au moins 12 caractères.")).toBeVisible();
  expect(await violations()).toEqual([]);
  await data.getByRole("button", { name: "Choisir une sauvegarde…" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await violations()).toEqual([]);
  await page.keyboard.press("Escape");
  await data.getByRole("button", { name: "Supprimer toutes mes données…" }).click();
  await page.getByRole("button", { name: "Tout supprimer" }).click();
  expect(await violations()).toEqual([]);
});
