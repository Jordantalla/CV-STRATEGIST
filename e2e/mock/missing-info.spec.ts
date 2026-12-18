import { expect, fakeExperience, IpcErrorFor, test } from "./setup";

type Page = import("@playwright/test").Page;
const tabs = (page: Page) => page.getByRole("navigation", { name: "Rubriques du profil" });
const EXP_ID = "0193f000-0000-7000-9000-0000000000e1";

test("profil vide : ce qui manque est listé par rubrique, avec un lien vers chacune", async ({ page }) => {
  await page.goto("/#/profil");
  await tabs(page).getByRole("link", { name: "À compléter" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Informations à compléter" })).toBeFocused();
  await expect(tabs(page).getByRole("link", { name: "À compléter" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("11 points à compléter, dans 5 rubriques.")).toBeVisible();

  const identity = page.getByRole("region", { name: /Identité/ });
  await expect(identity.getByRole("listitem")).toHaveText([
    "Nom et prénom à indiquer.",
    "Adresse e-mail à indiquer.",
    "Téléphone à indiquer.",
    "Ville à indiquer.",
    "Titre du profil à indiquer (le poste ou le domaine visé, en une ligne).",
    "Disponibilité à préciser.",
    "Mobilité à préciser.",
  ]);
  // Certifications et projets ne sont pas exigés : pas de rubrique vide signalée.
  await expect(page.getByRole("heading", { level: 2, name: /Certifications|Projets/ })).toHaveCount(0);

  await page.getByRole("link", { name: "Ouvrir la rubrique Langues" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Langues" })).toBeVisible();
});

test("entrées incomplètes regroupées sous leur intitulé ; note du profil chargé retirée quand c'est fait", async ({ page, backend }) => {
  backend.experiences.push(fakeExperience({ id: EXP_ID, title: "Analyste fictif", organization: "Société fictive" }));
  backend.notes.push(
    { id: "0193f000-0000-7000-9000-0000000000n1", rubric: "experience", entityId: EXP_ID, note: "Dates et missions à confirmer." },
    { id: "0193f000-0000-7000-9000-0000000000n2", rubric: "identity", entityId: null, note: "Disponibilité à confirmer avec l'école." },
  );
  await page.goto("/#/profil/a-completer");
  const experience = page.getByRole("region", { name: /Expériences/ });
  await expect(experience.getByRole("heading", { level: 3, name: "Analyste fictif — Société fictive" })).toBeVisible();
  await expect(experience.getByRole("list", { name: "Analyste fictif — Société fictive" }).getByRole("listitem")).toHaveText([
    /Note : Dates et missions à confirmer\./,
    "Date de début à indiquer.",
    "Date de fin à indiquer, ou « en cours ».",
    "Missions ou réalisations à détailler.",
  ]);

  await page.getByRole("button", { name: "C'est fait : Disponibilité à confirmer avec l'école." }).click();
  await expect(page.getByRole("status")).toContainText("Point retiré de la liste.");
  expect(backend.callsOf("missing_note_delete")).toEqual([{ id: "0193f000-0000-7000-9000-0000000000n2" }]);
  await expect(page.getByText("Disponibilité à confirmer avec l'école.")).toHaveCount(0);
  // Le focus passe à la note suivante.
  await expect(page.getByRole("button", { name: "C'est fait : Dates et missions à confirmer." })).toBeFocused();

  backend.on("missing_note_delete", IpcErrorFor({ kind: "storage" }));
  await page.getByRole("button", { name: "C'est fait : Dates et missions à confirmer." }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByText("Dates et missions à confirmer.")).toBeVisible();
});

test("chargement impossible : message expliqué, aucune liste trompeuse", async ({ page, backend }) => {
  backend.on("skill_list", IpcErrorFor({ kind: "storage" }));
  await page.goto("/#/profil/a-completer");
  await expect(page.getByText(/points? à compléter/)).toHaveCount(0);
  await expect(page.locator("main").getByText(/stockage|enregistr|réessayez/i).first()).toBeVisible();
});

test("paramètres : charger un profil de démonstration, puis le retirer après confirmation", async ({ page, backend }) => {
  await page.goto("/#/parametres");
  const section = page.getByRole("region", { name: "Profil de démonstration" });
  await expect(section.getByText(/Aucun profil de démonstration chargé/)).toBeVisible();

  // Boîte de dialogue fermée sans choix : rien ne change.
  await section.getByRole("button", { name: "Charger un profil depuis un fichier…" }).click();
  await expect(section.getByText(/Aucun profil de démonstration chargé/)).toBeVisible();
  await expect(section.getByRole("status")).toHaveCount(0);

  // Profil déjà rempli : refus expliqué.
  backend.on("demo_load", IpcErrorFor({ kind: "validation", field: "demoFile", code: "not_empty" }));
  await section.getByRole("button", { name: "Charger un profil depuis un fichier…" }).click();
  await expect(section.getByRole("alert")).toContainText("ne se charge que dans un profil vide");

  // Entrée invalide : la section du fichier est nommée.
  backend.on("demo_load", IpcErrorFor({ kind: "validation", field: "demoFile", code: "skills" }));
  await section.getByRole("button", { name: "Charger un profil depuis un fichier…" }).click();
  await expect(section.getByRole("alert")).toContainText("entrée invalide dans les compétences");

  backend.on("demo_load", () => {
    backend.demoItems = 24;
    return { outcome: "loaded", items: 24 };
  });
  await section.getByRole("button", { name: "Charger un profil depuis un fichier…" }).click();
  await expect(section.getByRole("status")).toContainText("Profil chargé : 24 entrées.");
  await expect(section.getByRole("link", { name: "Voir les informations à compléter" })).toHaveAttribute("href", "#/profil/a-completer");
  await expect(section.getByText("Profil de démonstration chargé : 24 entrées encore présentes.")).toBeVisible();

  await section.getByRole("button", { name: "Retirer le profil de démonstration" }).click();
  const dialog = page.getByRole("dialog", { name: "Retirer le profil de démonstration ?" });
  await expect(dialog).toContainText("Ce que vous avez ajouté vous-même reste.");
  await expect(dialog.getByRole("button", { name: "Annuler" })).toBeFocused();
  await dialog.getByRole("button", { name: "Retirer" }).click();
  await expect(section.getByRole("status")).toContainText("Profil de démonstration retiré : 24 entrées supprimées.");
  await expect(section.getByRole("button", { name: "Charger un profil depuis un fichier…" })).toBeVisible();
  expect(backend.callsOf("demo_remove")).toHaveLength(1);
});
