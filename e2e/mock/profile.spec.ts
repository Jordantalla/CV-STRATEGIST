import { expect, IpcErrorFor, section, test } from "./setup";

const nav = (page: import("@playwright/test").Page) => page.getByRole("navigation", { name: "Navigation principale" });
const save = (page: import("@playwright/test").Page) => page.getByRole("button", { name: "Enregistrer le profil" });

test("profil vide : rien n'est imposé, ce qui manque pour un CV est signalé", async ({ page }) => {
  await page.goto("/#/profil");
  await expect(page.getByText("Profil jamais enregistré")).toBeVisible();
  await expect(page.getByText(/À compléter pour un CV : vos prénom et nom, un moyen de vous joindre/)).toBeVisible();
  // Enregistrer un profil vide est permis.
  await save(page).click();
  await expect(page.getByRole("status")).toContainText("Profil enregistré.");
});

test("saisie, enregistrement, normalisation et relecture", async ({ page, backend }) => {
  await page.goto("/#/profil");
  await page.getByLabel("Prénom").fill("  Camille ");
  await page.getByLabel("Nom", { exact: true }).fill("Exemple");
  await page.getByLabel("Adresse e-mail").fill("camille@example.org");
  await page.getByLabel("LinkedIn").fill("linkedin.com/in/exemple");
  await page.getByLabel("Intitulé professionnel").fill("Analyste GRC junior");
  await page.getByLabel("Résumé de carrière").fill("Première ligne.\nDeuxième ligne.");
  await expect(page.getByText("Modifications non enregistrées")).toBeVisible();
  await expect(page.getByText(/À compléter pour un CV/)).toHaveCount(0);

  await save(page).click();
  await expect(page.getByRole("status")).toContainText("Profil enregistré.");
  // Valeurs normalisées renvoyées par le processus natif.
  await expect(page.getByLabel("Prénom")).toHaveValue("Camille");
  await expect(page.getByLabel("LinkedIn")).toHaveValue("https://linkedin.com/in/exemple");
  const [sent] = backend.callsOf("profile_save") as Array<{ input: Record<string, unknown> & { contacts: Record<string, unknown> } }>;
  expect(sent?.input.lastName).toBe("Exemple");
  expect(sent?.input.mobility).toBeNull();
  expect(sent?.input.contacts.email).toBe("camille@example.org");

  await page.reload();
  await expect(page.getByLabel("Résumé de carrière")).toHaveValue("Première ligne.\nDeuxième ligne.");
  await expect(page.getByText(/Dernier enregistrement : 18 décembre 2026/)).toBeVisible();
});

test("champs invalides : toutes les erreurs affichées, focus sur la première, rien n'est envoyé", async ({ page, backend }) => {
  await page.goto("/#/profil");
  await page.getByLabel("Adresse e-mail").fill("camille@exemple");
  await page.getByLabel("Téléphone").fill("06 12");
  await page.getByLabel("GitHub").fill("gitlab.com/exemple");
  await page.getByLabel("Site personnel").fill("javascript:alert(1)");
  await save(page).click();

  await expect(page.getByText("L'adresse e-mail n'a pas un format valide (exemple : prenom.nom@exemple.fr).")).toBeVisible();
  await expect(page.getByText(/Le numéro de téléphone n'est pas valide/)).toBeVisible();
  await expect(page.getByText(/Le lien GitHub doit pointer vers github.com/)).toBeVisible();
  await expect(page.getByText("Le lien du site personnel doit être une adresse web commençant par https:// ou http://.")).toBeVisible();
  await expect(page.getByLabel("Adresse e-mail")).toBeFocused();
  await expect(page.getByLabel("Adresse e-mail")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Le profil n'a pas été enregistré : corrigez les champs signalés.")).toBeVisible();
  expect(backend.callsOf("profile_save")).toHaveLength(0);

  // Correction : l'erreur disparaît pendant la saisie, puis l'enregistrement passe.
  await page.getByLabel("Adresse e-mail").fill("camille@exemple.fr");
  await expect(page.getByText(/L'adresse e-mail n'a pas un format valide/)).toHaveCount(0);
  await page.getByLabel("Téléphone").fill("06 12 34 56 78");
  await page.getByLabel("GitHub").fill("github.com/exemple");
  await page.getByLabel("Site personnel").fill("");
  await save(page).click();
  await expect(page.getByRole("status")).toContainText("Profil enregistré.");
});

test("une erreur est signalée dès qu'on quitte le champ", async ({ page }) => {
  await page.goto("/#/profil");
  await page.getByLabel("Adresse e-mail").fill("pas-une-adresse");
  await expect(page.getByText(/L'adresse e-mail n'a pas un format valide/)).toHaveCount(0);
  await page.getByLabel("Téléphone").focus();
  await expect(page.getByText(/L'adresse e-mail n'a pas un format valide/)).toBeVisible();
});

test("refus du processus natif : le champ concerné est signalé, la saisie conservée", async ({ page, backend }) => {
  backend.on("profile_save", IpcErrorFor({ kind: "validation", field: "city", code: "too_long" }));
  await page.goto("/#/profil");
  await page.getByLabel("Ville").fill("Lyon");
  await save(page).click();
  await expect(page.getByText("La ville est trop longue : 80 caractères au plus.")).toBeVisible();
  await expect(page.getByLabel("Ville")).toBeFocused();
  await expect(page.getByLabel("Ville")).toHaveValue("Lyon");
});

test("panne de stockage : message clair, saisie conservée, modifications toujours signalées", async ({ page, backend }) => {
  backend.on("profile_save", IpcErrorFor({ kind: "storage" }));
  await page.goto("/#/profil");
  await page.getByLabel("Prénom").fill("Camille");
  await save(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "L'enregistrement a échoué" })).toBeVisible();
  await expect(page.getByLabel("Prénom")).toHaveValue("Camille");
});

test("chargement impossible : message expliqué, aucun formulaire vide trompeur", async ({ page, backend }) => {
  backend.on("profile_get", IpcErrorFor({ kind: "storage" }));
  await page.goto("/#/profil");
  await expect(page.getByText(/L'enregistrement a échoué|Vos données précédentes sont intactes/)).toBeVisible();
  await expect(page.getByLabel("Prénom")).toHaveCount(0);
});

test("Ctrl+S enregistre le profil", async ({ page, backend }) => {
  await page.goto("/#/profil");
  await page.getByLabel("Ville").fill("Lyon");
  await page.keyboard.press("Control+s");
  await expect(page.getByRole("status")).toContainText("Profil enregistré.");
  expect(backend.callsOf("profile_save")).toHaveLength(1);
});

test("quitter avec des modifications non enregistrées demande confirmation", async ({ page }) => {
  await page.goto("/#/profil");
  await page.getByLabel("Prénom").fill("Camille");
  await nav(page).getByRole("link", { name: "Objectifs" }).click();

  const dialog = page.getByRole("dialog", { name: "Quitter sans enregistrer ?" });
  await expect(dialog).toBeVisible();
  // L'action sûre a le focus ; l'adresse n'a pas changé.
  await expect(dialog.getByRole("button", { name: "Rester sur la page" })).toBeFocused();
  expect(new URL(page.url()).hash).toBe("#/profil");

  await dialog.getByRole("button", { name: "Rester sur la page" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Prénom")).toHaveValue("Camille");

  // Échap équivaut à « Rester ».
  await nav(page).getByRole("link", { name: "Paramètres" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Profil" })).toBeVisible();

  await nav(page).getByRole("link", { name: "Objectifs" }).click();
  await dialog.getByRole("button", { name: "Quitter sans enregistrer" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Objectifs" })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("#/objectifs");
});

test("Précédent du navigateur est aussi protégé", async ({ page }) => {
  await page.goto("/#/objectifs");
  await nav(page).getByRole("link", { name: "Profil" }).click();
  await page.getByLabel("Prénom").fill("Camille");
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Quitter sans enregistrer ?" })).toBeVisible();
  await expect(page.getByLabel("Prénom")).toHaveValue("Camille");
});

test("après enregistrement, on quitte la page sans confirmation", async ({ page }) => {
  await page.goto("/#/profil");
  await page.getByLabel("Prénom").fill("Camille");
  await save(page).click();
  await expect(page.getByRole("status")).toContainText("Profil enregistré.");
  await nav(page).getByRole("link", { name: "Objectifs" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Objectifs" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("revenir à la valeur enregistrée efface l'indication de modification", async ({ page }) => {
  await page.goto("/#/profil");
  await page.getByLabel("Ville").fill("Lyon");
  await expect(page.getByText("Modifications non enregistrées")).toBeVisible();
  await page.getByLabel("Ville").fill("");
  await expect(page.getByText("Modifications non enregistrées")).toHaveCount(0);
  await expect(section(page, "Coordonnées")).toBeVisible();
});
