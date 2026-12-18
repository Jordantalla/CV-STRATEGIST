import { expect, IpcErrorFor, test } from "./setup";

type Page = import("@playwright/test").Page;
const tabs = (page: Page) => page.getByRole("navigation", { name: "Rubriques du profil" });
const editor = (page: Page, name: RegExp | string) => page.getByRole("region", { name });

test("rubriques du profil : onglets, menu principal toujours actif sur « Profil »", async ({ page }) => {
  await page.goto("/#/profil");
  await tabs(page).getByRole("link", { name: "Formations" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Formations" })).toBeFocused();
  await expect(tabs(page).getByRole("link", { name: "Formations" })).toHaveAttribute("aria-current", "page");
  const menuProfil = page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Profil" });
  await expect(menuProfil).toHaveAttribute("aria-current", "true");
  await tabs(page).getByRole("link", { name: "Expériences" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Expériences" })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("#/profil/experiences");
  await tabs(page).getByRole("link", { name: "Identité et présentation" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profil" })).toBeVisible();
});

test("formation : ajout, validation, modification, suppression confirmée", async ({ page, backend }) => {
  await page.goto("/#/profil/formations");
  await expect(page.getByText("Aucune formation enregistrée.")).toBeVisible();
  await page.getByRole("button", { name: "Ajouter une formation" }).click();
  const form = editor(page, "Nouvelle formation");
  await expect(form.getByLabel("Établissement")).toBeFocused();

  // Envoi vide : erreurs sur les champs obligatoires, focus sur le premier.
  await form.getByRole("button", { name: "Enregistrer la formation" }).click();
  await expect(form.getByText("L'établissement est obligatoire.")).toBeVisible();
  await expect(form.getByText("Indiquez le statut de la formation : obtenue, en cours ou interrompue.")).toBeVisible();
  await expect(form.getByLabel("Établissement")).toBeFocused();
  expect(backend.callsOf("education_create")).toHaveLength(0);

  await form.getByLabel("Établissement").fill("École fictive");
  await form.getByLabel("Diplôme").fill("Master fictif");
  await form.getByRole("radio", { name: "En cours" }).check();
  await expect(form.getByRole("group", { name: "Fin prévue (facultatif)" })).toBeVisible();
  // Dates : fin avant le début, puis mois sans année.
  await form.getByRole("group", { name: /Début/ }).getByLabel("Année").fill("2025");
  await form.getByRole("group", { name: /Fin prévue/ }).getByLabel("Année").fill("2024");
  await form.getByRole("button", { name: "Enregistrer la formation" }).click();
  await expect(form.getByText("La date de fin précède la date de début. Vérifiez les deux dates.")).toBeVisible();
  await form.getByRole("group", { name: /Fin prévue/ }).getByLabel("Année").fill("");
  await form.getByRole("group", { name: /Fin prévue/ }).getByLabel("Mois").selectOption({ label: "juin" });
  await expect(form.getByText("La date de fin a un mois sans année : indiquez l'année, ou retirez le mois.")).toBeVisible();
  await form.getByRole("group", { name: /Fin prévue/ }).getByLabel("Année").fill("2027");
  await form.getByRole("button", { name: "Enregistrer la formation" }).click();

  await expect(page.getByRole("status")).toContainText("Formation enregistrée.");
  const list = page.getByRole("list", { name: "Formations enregistrées" });
  await expect(list.getByRole("heading", { level: 3, name: "Master fictif" })).toBeVisible();
  await expect(list.getByText("2025 – juin 2027 · En cours")).toBeVisible();
  // Le focus revient sur l'entrée enregistrée.
  await expect(page.getByRole("button", { name: "Modifier la formation Master fictif" })).toBeFocused();
  const [sent] = backend.callsOf("education_create") as Array<{ input: Record<string, unknown> }>;
  expect(sent?.input).toMatchObject({ startDate: "2025", endDate: "2027-06", status: "in_progress", specialty: null });

  // Modification.
  await page.getByRole("button", { name: "Modifier la formation Master fictif" }).click();
  const edit = editor(page, "Modifier la formation Master fictif");
  await expect(page.getByRole("button", { name: "Ajouter une formation" })).toHaveCount(0);
  await edit.getByRole("radio", { name: "Obtenu" }).check();
  await edit.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(list.getByText("2025 – juin 2027 · Obtenu")).toBeVisible();

  // Suppression : confirmation, Annuler par défaut, puis confirmer.
  await page.getByRole("button", { name: "Supprimer la formation Master fictif" }).click();
  const dialog = page.getByRole("dialog", { name: "Supprimer cette formation ?" });
  await expect(dialog.getByRole("button", { name: "Annuler" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Supprimer la formation Master fictif" })).toBeVisible();
  await page.getByRole("button", { name: "Supprimer la formation Master fictif" }).click();
  await dialog.getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByRole("status")).toContainText("Formation supprimée.");
  await expect(page.getByText("Aucune formation enregistrée.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ajouter une formation" })).toBeFocused();
});

test("formation : refus du processus natif signalé au champ, saisie conservée", async ({ page, backend }) => {
  backend.on("education_create", IpcErrorFor({ kind: "validation", field: "degree", code: "too_long" }));
  await page.goto("/#/profil/formations");
  await page.getByRole("button", { name: "Ajouter une formation" }).click();
  const form = editor(page, "Nouvelle formation");
  await form.getByLabel("Établissement").fill("École fictive");
  await form.getByLabel("Diplôme").fill("Master");
  await form.getByRole("radio", { name: "Obtenu" }).check();
  await form.getByRole("button", { name: "Enregistrer la formation" }).click();
  await expect(form.getByText("Le diplôme est trop long : 200 caractères au plus.")).toBeVisible();
  await expect(form.getByLabel("Diplôme")).toBeFocused();
  await expect(form.getByLabel("Établissement")).toHaveValue("École fictive");
});

test("formation : quitter un formulaire modifié demande confirmation", async ({ page }) => {
  await page.goto("/#/profil/formations");
  await page.getByRole("button", { name: "Ajouter une formation" }).click();
  await editor(page, "Nouvelle formation").getByLabel("Établissement").fill("Brouillon");
  await tabs(page).getByRole("link", { name: "Expériences" }).click();
  await expect(page.getByRole("dialog", { name: "Quitter sans enregistrer ?" })).toBeVisible();
  await page.getByRole("button", { name: "Rester sur la page" }).click();
  await expect(editor(page, "Nouvelle formation").getByLabel("Établissement")).toHaveValue("Brouillon");
  // Annuler ferme le formulaire ; la page se quitte alors librement.
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("button", { name: "Ajouter une formation" })).toBeFocused();
  await tabs(page).getByRole("link", { name: "Expériences" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Expériences" })).toBeVisible();
});

test("expérience : éléments détaillés ajoutés, réordonnés, retirés ; identifiants conservés", async ({ page, backend }) => {
  await page.goto("/#/profil/experiences");
  await expect(page.getByText("Aucune expérience enregistrée.")).toBeVisible();
  await page.getByRole("button", { name: "Ajouter une expérience" }).click();
  const form = editor(page, "Nouvelle expérience");
  await expect(form.getByLabel("Type d'expérience")).toBeFocused();

  await form.getByRole("button", { name: "Enregistrer l'expérience" }).click();
  await expect(form.getByText("Choisissez le type d'expérience.")).toBeVisible();
  await expect(form.getByText("L'intitulé est obligatoire.")).toBeVisible();

  await form.getByLabel("Type d'expérience").selectOption({ label: "Expérience professionnelle" });
  await form.getByLabel("Type de contrat").selectOption({ label: "CDD" });
  await form.getByLabel("Intitulé du poste").fill("Technicien fictif");
  await form.getByLabel("Entreprise ou organisation").fill("Entreprise fictive");
  await form.getByRole("group", { name: /Début/ }).getByLabel("Mois").selectOption({ label: "mars" });
  await form.getByRole("group", { name: /Début/ }).getByLabel("Année").fill("2024");
  await form.getByLabel("En cours").check();
  await expect(form.getByRole("group", { name: /Fin/ }).getByLabel("Année")).toBeDisabled();

  // Trois éléments ; le nouveau texte reçoit le focus.
  for (const text of ["Première mission", "Deuxième", "Troisième"]) {
    await form.getByRole("button", { name: "Ajouter un élément" }).click();
    await expect(form.getByLabel(/Texte de l'élément \d/).last()).toBeFocused();
    await page.keyboard.type(text);
  }
  await form.getByLabel("Type de l'élément 3").selectOption({ label: "Résultat mesurable" });
  // Le troisième remonte en tête ; le focus suit l'élément déplacé.
  await form.getByRole("button", { name: "Monter l'élément 3" }).click();
  await expect(form.getByRole("button", { name: "Monter l'élément 2" })).toBeFocused();
  await form.getByRole("button", { name: "Monter l'élément 2" }).click();
  await expect(form.getByRole("button", { name: "Descendre l'élément 1" })).toBeFocused();
  // Un élément vide est signalé à sa ligne.
  await form.getByLabel("Texte de l'élément 3").fill("  ");
  await form.getByRole("button", { name: "Enregistrer l'expérience" }).click();
  await expect(form.getByText("L'élément 3 est vide : écrivez son texte ou retirez-le.")).toBeVisible();
  await expect(form.getByLabel("Texte de l'élément 3")).toBeFocused();
  // Retirer le dernier élément place le focus sur le précédent.
  await form.getByRole("button", { name: "Retirer l'élément 3" }).click();
  await expect(form.getByLabel("Texte de l'élément 2")).toBeFocused();
  await form.getByRole("button", { name: "Enregistrer l'expérience" }).click();

  await expect(page.getByRole("status")).toContainText("Expérience enregistrée.");
  const entry = page.getByRole("list", { name: "Expériences enregistrées" }).getByRole("listitem").first();
  await expect(entry.getByRole("heading", { level: 3, name: "Technicien fictif" })).toBeVisible();
  await expect(entry.getByText("Expérience professionnelle · CDD · Entreprise fictive")).toBeVisible();
  await expect(entry.getByText("mars 2024 – aujourd'hui")).toBeVisible();
  await expect(entry.getByRole("listitem")).toHaveText(["Résultat mesurable : Troisième", "Mission : Première mission"]);
  const [created] = backend.callsOf("experience_create") as Array<{ input: Record<string, unknown> }>;
  expect(created?.input).toMatchObject({
    kind: "job",
    contractType: "fixed_term",
    startDate: "2024-03",
    endDate: null,
    isCurrent: true,
    items: [
      { kind: "result", text: "Troisième" },
      { kind: "mission", text: "Première mission" },
    ],
  });

  // Modification : les identifiants des éléments existants sont renvoyés.
  await page.getByRole("button", { name: "Modifier l'expérience Technicien fictif" }).click();
  const edit = editor(page, "Modifier l'expérience Technicien fictif");
  await edit.getByLabel("Type d'expérience").selectOption({ label: "Projet personnel" });
  await expect(edit.getByLabel("Type de contrat")).toHaveCount(0);
  await expect(edit.getByLabel("Nom du projet")).toHaveValue("Technicien fictif");
  await edit.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(page.getByRole("status")).toContainText("Expérience enregistrée.");
  const [updated] = backend.callsOf("experience_update") as Array<{ input: { contractType: unknown; items: Array<{ id?: string }> } }>;
  expect(updated?.input.contractType).toBeNull();
  expect(updated?.input.items.every((i) => typeof i.id === "string")).toBe(true);

  await page.getByRole("button", { name: "Supprimer l'expérience Technicien fictif" }).click();
  await expect(page.getByRole("dialog")).toContainText("« Technicien fictif » et ses 2 éléments détaillés seront supprimés de votre profil.");
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Aucune expérience enregistrée.")).toBeVisible();
});

test("expérience : en cours et date de fin incompatibles côté processus natif", async ({ page, backend }) => {
  backend.on("experience_create", IpcErrorFor({ kind: "validation", field: "endDate", code: "current" }));
  await page.goto("/#/profil/experiences");
  await page.getByRole("button", { name: "Ajouter une expérience" }).click();
  const form = editor(page, "Nouvelle expérience");
  await form.getByLabel("Type d'expérience").selectOption({ label: "Stage" });
  await form.getByLabel("Intitulé du poste").fill("Stagiaire");
  await form.getByRole("button", { name: "Enregistrer l'expérience" }).click();
  await expect(form.getByText(/Une expérience en cours n'a pas de date de fin/)).toBeVisible();
});

test("chargement impossible : message expliqué, aucune liste vide trompeuse", async ({ page, backend }) => {
  backend.on("experience_list", IpcErrorFor({ kind: "storage" }));
  await page.goto("/#/profil/experiences");
  await expect(page.getByRole("main").getByText(/L'enregistrement a échoué|Vos données précédentes sont intactes/)).toBeVisible();
  await expect(page.getByText("Aucune expérience enregistrée.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ajouter une expérience" })).toHaveCount(0);
});
