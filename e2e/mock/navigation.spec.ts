import { expect, test } from "./setup";

const nav = (page: import("@playwright/test").Page) => page.getByRole("navigation", { name: "Navigation principale" });

test("adresse vide : le tableau de bord s'affiche, sans entrée d'historique en plus", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("#/accueil");
  await expect(page).toHaveTitle("Tableau de bord — CV Strategist");
  await expect(nav(page).getByRole("link", { name: "Tableau de bord" })).toHaveAttribute("aria-current", "page");
});

test("le menu mène à chaque page ; titre, page active et focus suivent", async ({ page }) => {
  await page.goto("/#/objectifs");
  const pages = [
    { link: "Importer un CV", h1: "Importer un CV", hash: "#/importer" },
    { link: "Mes CV", h1: "Mes CV", hash: "#/cv" },
    { link: "Paramètres", h1: "Paramètres", hash: "#/parametres" },
    { link: "Profil", h1: "Profil", hash: "#/profil" },
    { link: "Objectifs", h1: "Objectifs", hash: "#/objectifs" },
  ];
  for (const p of pages) {
    await nav(page).getByRole("link", { name: p.link }).click();
    const h1 = page.getByRole("heading", { level: 1, name: p.h1 });
    await expect(h1).toBeVisible();
    // Le titre reçoit le focus : un lecteur d'écran annonce la nouvelle page.
    await expect(h1).toBeFocused();
    await expect(page).toHaveTitle(`${p.h1} — CV Strategist`);
    expect(new URL(page.url()).hash).toBe(p.hash);
    await expect(nav(page).locator('[aria-current="page"]')).toHaveText(p.link);
  }
});

test("Retour et Suivant du navigateur changent de page", async ({ page }) => {
  await page.goto("/#/objectifs");
  await nav(page).getByRole("link", { name: "Paramètres" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Paramètres" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Objectifs" })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { level: 1, name: "Paramètres" })).toBeVisible();
});

test("une page est conservée au rechargement", async ({ page }) => {
  await page.goto("/#/importer");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Importer un CV" })).toBeVisible();
});

test("adresse inconnue : page introuvable avec un lien de retour, aucune entrée active", async ({ page }) => {
  await page.goto("/#/n-existe-pas");
  await expect(page.getByRole("heading", { level: 1, name: "Page introuvable" })).toBeVisible();
  await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(0);
  await page.getByRole("link", { name: "Revenir au tableau de bord" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
});

test("changer de page puis revenir repart d'un état neuf (saisie non conservée entre pages)", async ({ page }) => {
  await page.goto("/#/objectifs");
  await page.getByLabel("Intitulé de l'objectif").fill("Brouillon");
  await nav(page).getByRole("link", { name: "Paramètres" }).click();
  await nav(page).getByRole("link", { name: "Objectifs" }).click();
  await expect(page.getByLabel("Intitulé de l'objectif")).toHaveValue("");
});

for (const size of [
  { width: 1024, height: 640 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
]) {
  test(`aucun débordement horizontal à ${size.width}×${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    for (const route of ["profil", "objectifs", "importer", "cv", "parametres"]) {
      await page.goto(`/#/${route}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `page ${route}`).toBeLessThanOrEqual(0);
      // Le menu reste visible en entier sans défilement de la page.
      await expect(nav(page).getByRole("link", { name: "Paramètres" })).toBeInViewport();
    }
  });
}
