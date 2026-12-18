import { expect, fakeExperience, fakeProject, IpcErrorFor, test } from "./setup";

type Page = import("@playwright/test").Page;
const tabs = (page: Page) => page.getByRole("navigation", { name: "Rubriques du profil" });
const editor = (page: Page, name: RegExp | string) => page.getByRole("region", { name });

const EXP_ID = "0193f000-0000-7000-9000-0000000000e1";
const PROJ_ID = "0193f000-0000-7000-9000-0000000000a1";

test("les sept rubriques du profil sont accessibles par les onglets", async ({ page }) => {
  await page.goto("/#/profil");
  for (const [tab, title, hash] of [
    ["Compétences", "Compétences", "#/profil/competences"],
    ["Certifications", "Certifications", "#/profil/certifications"],
    ["Projets", "Projets", "#/profil/projets"],
    ["Langues", "Langues", "#/profil/langues"],
  ] as const) {
    await tabs(page).getByRole("link", { name: tab }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeFocused();
    await expect(tabs(page).getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
    expect(new URL(page.url()).hash).toBe(hash);
  }
});

test("compétence : justificatifs, regroupement par catégorie, compétence sans preuve signalée", async ({ page, backend }) => {
  backend.experiences.push(fakeExperience({ id: EXP_ID, title: "Analyste fictif", organization: "Société fictive" }));
  backend.projects.push(fakeProject({ id: PROJ_ID, name: "Outil fictif", status: "in_development" }));
  await page.goto("/#/profil/competences");
  await expect(page.getByText("Aucune compétence enregistrée.")).toBeVisible();
  await page.getByRole("button", { name: "Ajouter une compétence" }).click();
  const form = editor(page, "Nouvelle compétence");
  await expect(form.getByLabel("Compétence")).toBeFocused();

  // Envoi vide : trois champs obligatoires, rien n'est envoyé.
  await form.getByRole("button", { name: "Enregistrer la compétence" }).click();
  await expect(form.getByText("Indiquez le nom de la compétence.")).toBeVisible();
  await expect(form.getByText("Choisissez la catégorie de la compétence.")).toBeVisible();
  await expect(form.getByText("Indiquez comment vous avez pratiqué cette compétence.")).toBeVisible();
  await expect(form.getByLabel("Compétence")).toBeFocused();
  expect(backend.callsOf("skill_create")).toHaveLength(0);

  await form.getByLabel("Compétence", { exact: true }).fill("Analyse de risques");
  await form.getByLabel("Catégorie").selectOption({ label: "Compétences métier" });
  await form.getByRole("radio", { name: "Utilisée professionnellement" }).check();
  await form.getByLabel("Niveau déclaré").selectOption({ label: "Avancé" });
  // Justificatifs groupés par source.
  await expect(form.getByRole("group", { name: "Expériences" }).getByRole("checkbox", { name: "Analyste fictif — Société fictive" })).toBeVisible();
  await form.getByRole("checkbox", { name: "Outil fictif" }).check();
  await form.getByRole("checkbox", { name: "Analyste fictif — Société fictive" }).check();
  await form.getByRole("button", { name: "Enregistrer la compétence" }).click();

  await expect(page.getByRole("status")).toContainText("Compétence enregistrée.");
  const [sent] = backend.callsOf("skill_create") as Array<{ input: Record<string, unknown> }>;
  // Ordre des justificatifs : celui de l'écran (expériences, puis projets).
  expect(sent?.input).toMatchObject({
    category: "business",
    declaredLevel: "advanced",
    masteryStatus: "professional",
    usageContext: null,
    evidence: [
      { sourceType: "experience", sourceId: EXP_ID },
      { sourceType: "project", sourceId: PROJ_ID },
    ],
  });
  const list = page.getByRole("region", { name: "Compétences enregistrées" });
  await expect(list.getByRole("heading", { level: 3, name: "Compétences métier" })).toBeVisible();
  await expect(list.getByRole("heading", { level: 4, name: "Analyse de risques" })).toBeVisible();
  await expect(list.getByText("Avancé · Utilisée professionnellement")).toBeVisible();
  await expect(list.getByText("Expérience : Analyste fictif — Société fictive ; Projet : Outil fictif")).toBeVisible();
  await expect(page.getByRole("button", { name: "Modifier la compétence Analyse de risques" })).toBeFocused();

  // Une seconde compétence, sans justificatif : signalée en texte, rangée dans sa catégorie.
  await page.getByRole("button", { name: "Ajouter une compétence" }).click();
  const second = editor(page, "Nouvelle compétence");
  await second.getByLabel("Compétence", { exact: true }).fill("Python");
  await second.getByLabel("Catégorie").selectOption({ label: "Compétences techniques" });
  await second.getByRole("radio", { name: "En cours d'apprentissage" }).check();
  await second.getByRole("button", { name: "Enregistrer la compétence" }).click();
  await expect(page.getByRole("status")).toContainText("Compétence enregistrée.");
  const headings = list.getByRole("heading", { level: 3 });
  await expect(headings).toHaveText(["Compétences techniques", "Compétences métier"]);
  await expect(list.getByRole("list", { name: "Compétences techniques" }).getByText(/Aucun justificatif/)).toBeVisible();

  // Même nom (casse différente) : refus du processus natif signalé au champ.
  await page.getByRole("button", { name: "Ajouter une compétence" }).click();
  const dup = editor(page, "Nouvelle compétence");
  await dup.getByLabel("Compétence", { exact: true }).fill("PYTHON");
  await dup.getByLabel("Catégorie").selectOption({ label: "Compétences informatiques" });
  await dup.getByRole("radio", { name: "Utilisée en projet" }).check();
  await dup.getByRole("button", { name: "Enregistrer la compétence" }).click();
  await expect(dup.getByText("Cette compétence est déjà dans votre profil : modifiez l'entrée existante.")).toBeVisible();
  await expect(dup.getByLabel("Compétence")).toBeFocused();
  await expect(dup.getByLabel("Compétence")).toHaveValue("PYTHON");
  await dup.getByRole("button", { name: "Annuler" }).click();

  // Suppression confirmée.
  await page.getByRole("button", { name: "Supprimer la compétence Python" }).click();
  const dialog = page.getByRole("dialog", { name: "Supprimer cette compétence ?" });
  await expect(dialog).toContainText("Ses justificatifs (expériences, projets…) restent intacts.");
  await dialog.getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByRole("status")).toContainText("Compétence supprimée.");
  await expect(list.getByRole("heading", { level: 4 })).toHaveText(["Analyse de risques"]);
});

test("compétence : sans source possible, l'éditeur renvoie vers les rubriques ; source supprimée entre-temps", async ({ page, backend }) => {
  await page.goto("/#/profil/competences");
  await page.getByRole("button", { name: "Ajouter une compétence" }).click();
  const form = editor(page, "Nouvelle compétence");
  await expect(form.getByText(/Votre profil ne contient encore ni expérience/)).toBeVisible();
  await expect(form.getByRole("link", { name: "Projets" })).toHaveAttribute("href", "#/profil/projets");
  await form.getByRole("button", { name: "Annuler" }).click();

  backend.projects.push(fakeProject({ id: PROJ_ID, name: "Outil fictif" }));
  backend.on("skill_create", IpcErrorFor({ kind: "validation", field: "evidence", code: "invalid" }));
  await page.reload();
  await page.getByRole("button", { name: "Ajouter une compétence" }).click();
  const again = editor(page, "Nouvelle compétence");
  await again.getByLabel("Compétence", { exact: true }).fill("Rust");
  await again.getByLabel("Catégorie").selectOption({ label: "Compétences techniques" });
  await again.getByRole("radio", { name: "Utilisée en projet" }).check();
  await again.getByRole("checkbox", { name: "Outil fictif" }).check();
  await again.getByRole("button", { name: "Enregistrer la compétence" }).click();
  await expect(again.getByRole("alert").first()).toContainText("Un justificatif choisi n'existe plus");
  await expect(again.getByLabel("Compétence")).toHaveValue("Rust");
});

test("certification : statut obligatoire, date selon le statut, lien de vérification contrôlé", async ({ page, backend }) => {
  await page.goto("/#/profil/certifications");
  await page.getByRole("button", { name: "Ajouter une certification" }).click();
  const form = editor(page, "Nouvelle certification");
  await form.getByLabel("Nom de la certification").fill("Certification fictive");
  await form.getByLabel("Lien de vérification").fill("javascript:alert(1)");
  await form.getByRole("button", { name: "Enregistrer la certification" }).click();
  await expect(form.getByText("Indiquez le statut de la certification : obtenue, en cours ou prévue.")).toBeVisible();
  await expect(form.getByText("Le lien de vérification doit être une adresse web commençant par https:// ou http://.")).toBeVisible();
  expect(backend.callsOf("certification_create")).toHaveLength(0);

  await form.getByRole("radio", { name: "Prévue" }).check();
  await expect(form.getByRole("group", { name: /Date prévue/ })).toBeVisible();
  await form.getByRole("group", { name: /Date prévue/ }).getByLabel("Mois").selectOption({ label: "mars" });
  await form.getByRole("group", { name: /Date prévue/ }).getByLabel("Année").fill("2027");
  await form.getByLabel("Lien de vérification").fill("verif.example.org/123");
  await form.getByRole("button", { name: "Enregistrer la certification" }).click();
  await expect(page.getByRole("status")).toContainText("Certification enregistrée.");
  const [sent] = backend.callsOf("certification_create") as Array<{ input: Record<string, unknown> }>;
  expect(sent?.input).toMatchObject({ status: "planned", date: "2027-03", verificationUrl: "verif.example.org/123", issuer: null });
  await expect(page.getByRole("list", { name: "Certifications enregistrées" }).getByText("Prévue · date prévue : mars 2027")).toBeVisible();
});

test("projet : type obligatoire, présenté comme projet et non comme emploi", async ({ page, backend }) => {
  await page.goto("/#/profil/projets");
  await page.getByRole("button", { name: "Ajouter un projet" }).click();
  const form = editor(page, "Nouveau projet");
  await form.getByLabel("Nom du projet").fill("Application fictive");
  await form.getByRole("button", { name: "Enregistrer le projet" }).click();
  await expect(form.getByText("Choisissez le type de projet : personnel ou académique.")).toBeVisible();
  await form.getByRole("radio", { name: "Projet personnel" }).check();
  await form.getByLabel("État (facultatif)").selectOption({ label: "En développement" });
  await form.getByLabel("Technologies utilisées").fill("Rust, React");
  await form.getByLabel("Lien du dépôt de code").fill("http://example.org/depot");
  await form.getByRole("button", { name: "Enregistrer le projet" }).click();
  await expect(page.getByRole("status")).toContainText("Projet enregistré.");
  const [sent] = backend.callsOf("project_create") as Array<{ input: Record<string, unknown> }>;
  expect(sent?.input).toMatchObject({ kind: "personal", status: "in_development", technologies: "Rust, React", demoUrl: null });
  const list = page.getByRole("list", { name: "Projets enregistrés" });
  await expect(list.getByText("Projet personnel · En développement")).toBeVisible();
  await expect(list.getByText("Code : http://example.org/depot")).toBeVisible();
});

test("langue : niveaux CECRL, langue maternelle, doublon refusé", async ({ page, backend }) => {
  await page.goto("/#/profil/langues");
  await page.getByRole("button", { name: "Ajouter une langue" }).click();
  let form = editor(page, "Nouvelle langue");
  await form.getByLabel("Langue", { exact: true }).fill("Français");
  await form.getByLabel("Niveau général (facultatif)").selectOption({ label: "Langue maternelle" });
  await form.getByRole("button", { name: "Enregistrer la langue" }).click();
  await expect(page.getByRole("status")).toContainText("Langue enregistrée.");

  await page.getByRole("button", { name: "Ajouter une langue" }).click();
  form = editor(page, "Nouvelle langue");
  await form.getByLabel("Langue", { exact: true }).fill("Anglais");
  await form.getByLabel("Niveau général (facultatif)").selectOption({ label: "B2 — Avancé ou indépendant" });
  const detail = form.getByRole("group", { name: /Détail par activité/ });
  await detail.getByLabel("Compréhension orale").selectOption({ label: "C1 — Autonome" });
  await detail.getByLabel("Expression écrite").selectOption({ label: "B1 — Niveau seuil" });
  await form.getByLabel("Certification (facultatif)").fill("Test fictif 850 (2024)");
  await form.getByRole("button", { name: "Enregistrer la langue" }).click();
  await expect(page.getByRole("status")).toContainText("Langue enregistrée.");
  const sent = (backend.callsOf("language_create") as Array<{ input: Record<string, unknown> }>)[1];
  expect(sent?.input).toMatchObject({ overallLevel: "B2", listening: "C1", speaking: null, reading: null, writing: "B1" });
  const list = page.getByRole("list", { name: "Langues enregistrées" });
  await expect(list.getByText("Langue maternelle")).toBeVisible();
  await expect(list.getByText("Compréhension orale C1 · Expression écrite B1")).toBeVisible();

  await page.getByRole("button", { name: "Ajouter une langue" }).click();
  form = editor(page, "Nouvelle langue");
  await form.getByLabel("Langue", { exact: true }).fill("anglais");
  await form.getByRole("button", { name: "Enregistrer la langue" }).click();
  await expect(form.getByText("Cette langue est déjà dans votre profil : modifiez l'entrée existante.")).toBeVisible();
});

test("rubrique L4 : modifications non enregistrées protégées, panne de chargement expliquée", async ({ page, backend }) => {
  await page.goto("/#/profil/langues");
  await page.getByRole("button", { name: "Ajouter une langue" }).click();
  await editor(page, "Nouvelle langue").getByLabel("Langue", { exact: true }).fill("Espagnol");
  await tabs(page).getByRole("link", { name: "Projets" }).click();
  const dialog = page.getByRole("dialog", { name: "Quitter sans enregistrer ?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /Rester/ }).click();
  await expect(editor(page, "Nouvelle langue").getByLabel("Langue")).toHaveValue("Espagnol");

  backend.on("project_list", IpcErrorFor({ kind: "storage" }));
  await page.goto("/#/profil/projets");
  await expect(page.getByRole("alert").or(page.locator(".text-danger")).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Ajouter un projet" })).toHaveCount(0);
});
