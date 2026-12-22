import { expect, section, test } from "./setup";

test("à propos : licence, conditions d'utilisation lisibles ; plus de réglage de clé d'API", async ({ page }) => {
  await page.goto("/#/parametres");
  const about = section(page, "À propos");
  await expect(about.getByText(/© 2026 Jordantalla\. Tous droits réservés\./)).toBeVisible();
  await about.getByText("Conditions d'utilisation").click();
  await expect(about.getByRole("heading", { level: 3, name: "Vos données" })).toBeVisible();
  await expect(about.getByText(/Rien n'est envoyé à l'auteur ni à un service en ligne/)).toBeVisible();
  await expect(page.getByText(/Clé d'API/)).toHaveCount(0);
});
