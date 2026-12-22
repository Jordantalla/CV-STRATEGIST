import { spawn, spawnSync } from "node:child_process";
import { statSync, existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { credentialTargets, expect, test } from "./realApp";

type Page = import("@playwright/test").Page;

const section = (page: Page, title: RegExp | string) =>
  page.locator("section").filter({ has: page.getByRole("heading", { level: 2, name: title }) });

/** Ouvre une page par le menu, comme un utilisateur. */
async function open(page: Page, link: string) {
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: link }).click();
  await expect(page.getByRole("heading", { level: 1, name: link })).toBeVisible();
}

// Base réelle de l'utilisateur : elle ne doit jamais être modifiée par ces tests.
const userDb = join(process.env.APPDATA ?? "", "com.cvstrategist.app", "cv-strategist.db");
const userDbBefore = existsSync(userDb) ? statSync(userDb).mtimeMs : null;

test.describe.configure({ mode: "serial" });

test("l'application démarre et le canal natif répond", async ({ app }) => {
  // Page d'accueil : le tableau de bord, lu dans la vraie base (L26).
  await expect(app.page.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
  await expect(app.page.getByRole("heading", { level: 2, name: "À faire" })).toBeVisible();
  await open(app.page, "Paramètres");
  await expect(app.page.getByText("Connecté")).toBeVisible();
  await expect(app.page.getByText(/CV Strategist \d+\.\d+\.\d+/)).toBeVisible();
});

test("objectif : création persistée dans SQLite, puis suppression", async ({ app }) => {
  const { page } = app;
  await open(page, "Objectifs");
  const targets = page.getByRole("main");
  await expect(targets.getByText("Aucun objectif enregistré.")).toBeVisible();
  await targets.getByRole("button", { name: "Ajouter" }).click();
  await expect(targets.getByRole("alert")).toContainText("L'intitulé est obligatoire.");

  await targets.getByLabel("Intitulé de l'objectif").fill("Auditeur sécurité — test e2e");
  await targets.getByRole("button", { name: "Ajouter" }).click();
  await expect(targets.getByText("Auditeur sécurité — test e2e")).toBeVisible();

  await page.reload();
  await expect(section(page, "Objectifs enregistrés").getByText("Auditeur sécurité — test e2e")).toBeVisible();
  expect(existsSync(join(app.dataDir, "cv-strategist.db"))).toBe(true);

  await section(page, "Objectifs enregistrés").getByRole("button", { name: "Supprimer l'objectif Auditeur sécurité — test e2e" }).click();
  await expect(section(page, "Objectifs enregistrés").getByText("Aucun objectif enregistré.")).toBeVisible();
});

test("profil : validation native, enregistrement persisté dans SQLite", async ({ app }) => {
  const { page } = app;
  await open(page, "Profil");
  await expect(page.getByText("Profil jamais enregistré")).toBeVisible();
  await page.getByLabel("Prénom").fill("Camille");
  await page.getByLabel("Nom", { exact: true }).fill("Exemple");
  await page.getByLabel("GitHub").fill("github.com/exemple");
  await page.getByLabel("Résumé de carrière").fill("Profil fictif de test.\nDeuxième ligne.");
  await page.getByRole("button", { name: "Enregistrer le profil" }).click();
  await expect(page.getByRole("status")).toContainText("Profil enregistré.");
  // Normalisation faite par le processus natif.
  await expect(page.getByLabel("GitHub")).toHaveValue("https://github.com/exemple");

  await page.reload();
  await expect(page.getByLabel("Nom", { exact: true })).toHaveValue("Exemple");
  await expect(page.getByLabel("Résumé de carrière")).toHaveValue("Profil fictif de test.\nDeuxième ligne.");
  await expect(page.getByText(/Dernier enregistrement :/)).toBeVisible();

  // Quitter sans enregistrer : confirmation, puis la valeur enregistrée reste.
  await page.getByLabel("Prénom").fill("Brouillon");
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Objectifs" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Quitter sans enregistrer" }).click();
  await open(page, "Profil");
  await expect(page.getByLabel("Prénom")).toHaveValue("Camille");
});

test("formations et expériences : validation native, persistance SQLite, éléments ordonnés", async ({ app }) => {
  const { page } = app;
  const tabs = page.getByRole("navigation", { name: "Rubriques du profil" });
  await open(page, "Profil");
  await tabs.getByRole("link", { name: "Formations" }).click();
  await page.getByRole("button", { name: "Ajouter une formation" }).click();
  await page.getByLabel("Établissement").fill("École fictive de test");
  await page.getByLabel("Diplôme").fill("Master fictif");
  await page.getByRole("radio", { name: "En cours" }).check();
  await page.getByRole("group", { name: /Début/ }).getByLabel("Mois").selectOption({ label: "septembre" });
  await page.getByRole("group", { name: /Début/ }).getByLabel("Année").fill("2025");
  await page.getByRole("button", { name: "Enregistrer la formation" }).click();
  await expect(page.getByRole("status")).toContainText("Formation enregistrée.");

  await tabs.getByRole("link", { name: "Expériences" }).click();
  await page.getByRole("button", { name: "Ajouter une expérience" }).click();
  await page.getByLabel("Type d'expérience").selectOption({ label: "Stage" });
  await page.getByLabel("Intitulé du poste").fill("Stagiaire fictif");
  await page.getByRole("group", { name: /Début/ }).getByLabel("Année").fill("2023");
  await page.getByRole("group", { name: /Fin/ }).getByLabel("Année").fill("2024");
  for (const text of ["Mission A", "Résultat B"]) {
    await page.getByRole("button", { name: "Ajouter un élément" }).click();
    await page.keyboard.type(text);
  }
  await page.getByRole("button", { name: "Monter l'élément 2" }).click();
  await page.getByRole("button", { name: "Enregistrer l'expérience" }).click();
  await expect(page.getByRole("status")).toContainText("Expérience enregistrée.");

  // Après rechargement, tout est relu depuis SQLite, dans l'ordre choisi.
  await page.reload();
  const entry = page.getByRole("list", { name: "Expériences enregistrées" }).getByRole("listitem").first();
  await expect(entry.getByText("Stage")).toBeVisible();
  await expect(entry.getByText("2023 – 2024")).toBeVisible();
  await expect(entry.getByRole("listitem")).toHaveText(["Mission : Résultat B", "Mission : Mission A"]);

  // Modifier en gardant les éléments, puis supprimer : les éléments partent avec l'expérience.
  await page.getByRole("button", { name: "Modifier l'expérience Stagiaire fictif" }).click();
  await page.getByRole("button", { name: "Retirer l'élément 1" }).click();
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(entry.getByRole("listitem")).toHaveText(["Mission : Mission A"]);
  await page.getByRole("button", { name: "Supprimer l'expérience Stagiaire fictif" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Aucune expérience enregistrée.")).toBeVisible();

  await tabs.getByRole("link", { name: "Formations" }).click();
  await expect(page.getByText("septembre 2025 · En cours")).toBeVisible();
});

test("compétences, certifications, projets, langues : justificatifs, unicité, cascade dans SQLite", async ({ app }) => {
  const { page } = app;
  const tabs = page.getByRole("navigation", { name: "Rubriques du profil" });
  await open(page, "Profil");

  await tabs.getByRole("link", { name: "Projets" }).click();
  await page.getByRole("button", { name: "Ajouter un projet" }).click();
  await page.getByLabel("Nom du projet").fill("Projet fictif de test");
  await page.getByRole("radio", { name: "Projet académique" }).check();
  await page.getByLabel("Lien du dépôt de code").fill("example.org/depot");
  await page.getByRole("button", { name: "Enregistrer le projet" }).click();
  await expect(page.getByRole("status")).toContainText("Projet enregistré.");
  // Le processus natif a normalisé le lien.
  await expect(page.getByText("Code : https://example.org/depot")).toBeVisible();

  await tabs.getByRole("link", { name: "Certifications" }).click();
  await page.getByRole("button", { name: "Ajouter une certification" }).click();
  await page.getByLabel("Nom de la certification").fill("Certification fictive de test");
  await page.getByRole("radio", { name: "En cours" }).check();
  await page.getByRole("button", { name: "Enregistrer la certification" }).click();
  await expect(page.getByRole("status")).toContainText("Certification enregistrée.");

  await tabs.getByRole("link", { name: "Compétences" }).click();
  await page.getByRole("button", { name: "Ajouter une compétence" }).click();
  await page.getByLabel("Compétence", { exact: true }).fill("Compétence fictive");
  await page.getByLabel("Catégorie").selectOption({ label: "Compétences techniques" });
  await page.getByRole("radio", { name: "Utilisée en projet" }).check();
  await page.getByRole("checkbox", { name: "Projet fictif de test" }).check();
  await page.getByRole("checkbox", { name: "Certification fictive de test" }).check();
  await page.getByRole("button", { name: "Enregistrer la compétence" }).click();
  await expect(page.getByRole("status")).toContainText("Compétence enregistrée.");

  // Doublon (casse différente) refusé par la contrainte NOCASE.
  await page.getByRole("button", { name: "Ajouter une compétence" }).click();
  await page.getByLabel("Compétence", { exact: true }).fill("COMPÉTENCE FICTIVE");
  await page.getByLabel("Catégorie").selectOption({ label: "Compétences métier" });
  await page.getByRole("radio", { name: "Utilisée en projet" }).check();
  await page.getByRole("button", { name: "Enregistrer la compétence" }).click();
  await expect(page.getByText("Cette compétence est déjà dans votre profil : modifiez l'entrée existante.")).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).click();

  await page.reload();
  const skill = page.getByRole("region", { name: "Compétences enregistrées" });
  await expect(skill.getByText("Projet : Projet fictif de test ; Certification : Certification fictive de test")).toBeVisible();

  // Supprimer le projet retire le justificatif (ON DELETE CASCADE), pas la compétence.
  await tabs.getByRole("link", { name: "Projets" }).click();
  await page.getByRole("button", { name: "Supprimer le projet Projet fictif de test" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Aucun projet enregistré.")).toBeVisible();
  await tabs.getByRole("link", { name: "Compétences" }).click();
  await expect(skill.getByText("Certification : Certification fictive de test")).toBeVisible();
  await expect(skill.getByText(/Projet fictif de test/)).toHaveCount(0);

  await tabs.getByRole("link", { name: "Langues" }).click();
  await page.getByRole("button", { name: "Ajouter une langue" }).click();
  await page.getByLabel("Langue", { exact: true }).fill("Langue fictive");
  await page.getByLabel("Niveau général (facultatif)").selectOption({ label: "C1 — Autonome" });
  await page.getByLabel("Expression orale").selectOption({ label: "B2 — Avancé ou indépendant" });
  await page.getByRole("button", { name: "Enregistrer la langue" }).click();
  await expect(page.getByRole("status")).toContainText("Langue enregistrée.");
  await page.reload();
  await expect(page.getByText("Expression orale B2")).toBeVisible();
});

test("informations à compléter : calculées depuis SQLite ; profil de démonstration non chargé", async ({ app }) => {
  const { page } = app;
  await open(page, "Profil");
  const tabs = page.getByRole("navigation", { name: "Rubriques du profil" });
  await tabs.getByRole("link", { name: "À compléter" }).click();
  // Les tests précédents ont laissé une compétence (certification pour seul justificatif) et une langue : rien à signaler pour elles.
  await expect(page.getByRole("heading", { level: 1, name: "Informations à compléter" })).toBeVisible();
  await expect(page.getByRole("region", { name: /Identité/ })).toBeVisible();
  // La formation (diplôme, statut « en cours », début connu) est complète ; l'expérience a été supprimée.
  await expect(page.getByRole("heading", { level: 2, name: /Formations|Compétences|Langues/ })).toHaveCount(0);
  await expect(page.getByRole("region", { name: /Expériences/ }).getByText("Aucune expérience enregistrée.")).toBeVisible();

  await open(page, "Paramètres");
  const demoSection = page.getByRole("region", { name: "Profil de démonstration" });
  await expect(demoSection.getByText(/Aucun profil de démonstration chargé/)).toBeVisible();
});

test("CV : créé depuis le profil, sélection persistée dans SQLite, aperçu Typst réel, cascade depuis le profil", async ({ app }) => {
  const { page } = app;
  const rubric = (name: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name }) });
  await open(page, "Mes CV");
  await page.getByLabel("Titre du CV").fill("CV fictif de test");
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "CV fictif de test" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Page 1 de l'aperçu du CV" })).toHaveAttribute("src", /^data:image\/svg\+xml/);
  await expect(page.getByText("Aucun problème de mise en page détecté.")).toBeVisible();
  await expect(rubric("Compétences").getByRole("heading", { level: 4, name: "Sur ce CV (1)" })).toBeVisible();

  await rubric("Langues").getByRole("button", { name: "Retirer Langue fictive du CV" }).click();
  await section(page, "Coordonnées affichées").getByRole("checkbox", { name: "GitHub" }).check();
  await page.getByRole("button", { name: "Monter la rubrique Certifications" }).click();
  // Modèle « Professionnel moderne » : rendu Typst réel du modèle, sans défaut de mise en page.
  await page.getByRole("radio", { name: "Professionnel moderne" }).check();
  await expect(page.getByText(/certains plus anciens peuvent mélanger l'ordre du texte/)).toBeVisible();
  await expect(page.getByText("Aucun problème de mise en page détecté.")).toBeVisible();
  // Réglages de mise en page (D-023), validés par Rust et enregistrés automatiquement.
  const layout = section(page, "Mise en page");
  await layout.getByLabel("Taille du texte").selectOption({ label: "11 pt" });
  await layout.getByLabel("Police du texte").selectOption("serif");
  await layout.getByRole("radio", { name: "Serré" }).check();
  await layout.locator("label", { hasText: "Vert sapin" }).click();
  await expect(page.getByText(/^Enregistré à \d\d:\d\d$/)).toBeVisible();
  await expect(page.getByText("Aucun problème de mise en page détecté.")).toBeVisible();

  await page.reload();
  await expect(layout.getByLabel("Taille du texte")).toHaveValue("11");
  await expect(layout.getByLabel("Police du texte")).toHaveValue("serif");
  await expect(layout.getByRole("radio", { name: "Serré" })).toBeChecked();
  await expect(layout.getByRole("radio", { name: "Vert sapin" })).toBeChecked();
  await expect(rubric("Langues").getByRole("heading", { level: 4, name: "Sur ce CV (0)" })).toBeVisible();
  await expect(section(page, "Coordonnées affichées").getByRole("checkbox", { name: "GitHub" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Professionnel moderne" })).toBeChecked();
  const order = await page.getByRole("list", { name: "Rubriques du CV" }).getByRole("heading", { level: 3 }).allTextContents();
  expect(order.indexOf("Certifications")).toBeLessThan(order.indexOf("Projets"));

  // Une compétence supprimée du profil disparaît du CV (clé étrangère, ON DELETE CASCADE).
  await open(page, "Profil");
  await page.getByRole("navigation", { name: "Rubriques du profil" }).getByRole("link", { name: "Compétences" }).click();
  await page.getByRole("button", { name: /^Supprimer .*Compétence fictive$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await open(page, "Mes CV");
  await page.getByRole("link", { name: "CV fictif de test" }).click();
  await expect(rubric("Compétences").getByRole("heading", { level: 4, name: "Sur ce CV (0)" })).toBeVisible();

  await page.getByRole("link", { name: "Tous mes CV" }).click();
  await page.getByRole("button", { name: "Supprimer le CV CV fictif de test" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Aucun CV pour le moment.")).toBeVisible();
});

test("rendu Typst réel dans l'éditeur : saut de page, débordement et page peu remplie ; annuler ; relecture ATS du PDF", async ({ app }) => {
  const { page } = app;
  const rubric = (name: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name }) });
  await open(page, "Mes CV");
  await page.getByLabel("Titre du CV").fill("CV fictif de rendu");
  await page.getByRole("button", { name: "Créer le CV" }).click();
  const render = section(page, "Aperçu");
  await expect(render.getByRole("img", { name: "Page 1 de l'aperçu du CV" })).toHaveAttribute("src", /^data:image\/svg\+xml/);
  await expect(render.getByText("Aucun problème de mise en page détecté.")).toBeVisible();

  // Une page visée, et Langues (rubrique non vide du profil fictif) forcées sur une nouvelle page : Typst produit deux pages.
  await section(page, "Mise en page").getByLabel("Nombre de pages visé").selectOption("1");
  await rubric("Langues").getByRole("checkbox", { name: "Commencer cette rubrique sur une nouvelle page" }).check();
  await expect(render.getByText(/Le CV fait 2 pages pour 1/)).toBeVisible();
  await expect(render.getByText(/La page 1 n'est remplie qu'à \d+ % avant la page suivante/)).toBeVisible();
  await expect(render.getByRole("img", { name: "Page 2 de l'aperçu du CV" })).toBeVisible();

  // Ctrl+Z retire le saut de page : retour à une page.
  await page.keyboard.press("Control+z");
  await expect(rubric("Langues").getByRole("checkbox", { name: "Commencer cette rubrique sur une nouvelle page" })).not.toBeChecked();
  await expect(render.getByText("Aucun problème de mise en page détecté.")).toBeVisible();

  await render.getByRole("button", { name: "Relire le PDF comme un ATS" }).click();
  await expect(render.getByText(/Texte lisible : \d+ éléments retrouvés dans l'ordre, accents et liens intacts\./)).toBeVisible();
  // Contrôle ATS (L12) : la relecture du vrai PDF Typst complète le diagnostic, sans problème de texte.
  const ats = page.getByRole("region", { name: "Contrôle ATS" });
  await expect(ats.getByText(/\d+ \/ 100/).first()).toBeVisible();
  await expect(ats.getByText(/mise en page, texte extrait/)).toBeVisible();
  await expect(ats.getByText(/mal lus dans le PDF|lus dans le désordre|pas lisibles en première page/)).toHaveCount(0);

  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  await page.getByRole("link", { name: "Tous mes CV" }).click();
  await page.getByRole("button", { name: "Supprimer le CV CV fictif de rendu" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Aucun CV pour le moment.")).toBeVisible();
});

test("export : sans fichier exporté, relire, ouvrir ou afficher n'agit sur rien", async ({ app }) => {
  const { page } = app;
  // Le frontend ne donne jamais de chemin : ces commandes ne portent que sur le dernier export.
  for (const cmd of ["export_last_pdf_bytes", "export_open_last", "export_reveal_last"]) {
    const result = await page.evaluate(
      (c) =>
        (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a?: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__
          .invoke(c, { path: "C:\\Windows\\win.ini" })
          .then(
            () => "ok",
            (e: unknown) => e,
          ),
      cmd,
    );
    expect(result).toEqual({ kind: "not_found" });
  }
});

test("versions et duplication : instantané figé dans SQLite, rendu Typst de la version, restauration, copie indépendante", async ({ app }) => {
  const { page } = app;
  await open(page, "Mes CV");
  await page.getByLabel("Titre du CV").fill("CV fictif versionné");
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "CV fictif versionné" })).toBeVisible();
  const versions = section(page, "Versions enregistrées");
  const layout = section(page, "Mise en page");
  await expect(page.getByText("Tout est enregistré")).toBeVisible();
  await versions.getByLabel("Nom de la version").fill("Envoyée à Société fictive");
  await versions.getByRole("button", { name: "Enregistrer une version" }).click();
  await expect(versions.getByRole("listitem")).toHaveCount(1);

  // Le CV change : police serif et deux pages visées → une.
  await layout.getByLabel("Police du texte").selectOption("serif");
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();

  // Après rechargement (relu depuis SQLite), la version est là et se rend telle qu'enregistrée par Typst.
  await page.reload();
  await expect(layout.getByLabel("Police du texte")).toHaveValue("serif");
  await versions.getByRole("button", { name: "Afficher la version Envoyée à Société fictive" }).click();
  const render = section(page, "Aperçu");
  await expect(render.getByText(/contenu figé/)).toBeVisible();
  await expect(render.getByRole("img", { name: "Page 1 de l'aperçu du CV" })).toHaveAttribute("src", /^data:image\/svg\+xml/);
  await render.getByRole("button", { name: "Relire le PDF comme un ATS" }).click();
  await expect(render.getByText(/Texte lisible : \d+ éléments retrouvés dans l'ordre/)).toBeVisible();
  await render.getByRole("button", { name: "Revenir au CV en cours" }).click();

  // Comparer (L22) : la version relue dans SQLite face au CV en cours.
  await versions.getByRole("button", { name: "Comparer la version Envoyée à Société fictive" }).click();
  const compare = page.getByRole("region", { name: "Comparer" });
  await expect(compare.getByText(/^1 différence de la version « Envoyée à Société fictive » au CV en cours\.$/)).toBeVisible();
  await expect(compare.getByRole("listitem")).toContainText("Modifié : Police — avant : ");
  await compare.getByRole("button", { name: "Fermer la comparaison" }).click();

  // Restaurer : la police d'origine revient et s'enregistre dans SQLite.
  await versions.getByRole("button", { name: "Restaurer la version Envoyée à Société fictive" }).click();
  await expect(layout.getByLabel("Police du texte")).toHaveValue("sans");
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  await page.reload();
  await expect(layout.getByLabel("Police du texte")).toHaveValue("sans");

  // Texte propre à ce CV : dans SQLite et dans le PDF relu, sans toucher au profil.
  const invoke = (cmd: string) =>
    page.evaluate((c) => (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string) => Promise<{ headline: string | null }> } }).__TAURI_INTERNALS__.invoke(c), cmd);
  const before = (await invoke("profile_get")).headline;
  const headline = section(page, "Intitulé sous votre nom");
  await headline.getByRole("button", { name: /pour ce CV : Intitulé/ }).click();
  await headline.getByRole("textbox").fill("Intitulé propre fictif");
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  await page.reload();
  await expect(headline.getByRole("textbox")).toHaveValue("Intitulé propre fictif");
  await render.getByRole("button", { name: "Relire le PDF comme un ATS" }).click();
  await expect(render.getByText(/Texte lisible : \d+ éléments retrouvés dans l'ordre/)).toBeVisible();
  expect((await invoke("profile_get")).headline).toBe(before);

  // Dupliquer : la copie s'ouvre, sans les versions de l'original.
  await page.getByRole("button", { name: "Dupliquer ce CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Copie de CV fictif versionné" })).toBeVisible();
  await expect(versions.getByText("Aucune version enregistrée pour ce CV.")).toBeVisible();
  await expect(headline.getByRole("textbox")).toHaveValue("Intitulé propre fictif");

  // Nettoyage : supprimer les deux CV supprime aussi la version (cascade).
  await page.getByRole("link", { name: "Tous mes CV" }).click();
  for (const title of ["Copie de CV fictif versionné", "CV fictif versionné"]) {
    await page.getByRole("button", { name: `Supprimer le CV ${title}`, exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
    await expect(page.getByRole("button", { name: `Supprimer le CV ${title}`, exact: true })).toHaveCount(0);
  }
  await expect(page.getByText("Aucun CV pour le moment.")).toBeVisible();
});

test("clé d'API (réglage retiré) : l'ancienne clé est effacée au démarrage, plus aucune commande ne la touche", async ({ app }) => {
  // La fixture en a déposé une avant de lancer l'application, comme l'aurait fait la version 0.2.
  expect(credentialTargets()).not.toContain(`${app.secretNamespace}/ai-api-key`);
  const refused = await app.page.evaluate(() =>
    (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke("api_key_status").then(
      () => "accepté",
      () => "refusé",
    ),
  );
  expect(refused).toBe("refusé");
  await open(app.page, "Paramètres");
  await expect(app.page.getByText(/Clé d'API/)).toHaveCount(0);
});

test("import validé : une seule transaction SQLite, sans remplacer le profil ni dupliquer", async ({ app }) => {
  const { page } = app;
  // Le choix du fichier passe par la boîte de dialogue native (non pilotable ici) : la
  // commande d'enregistrement est appelée comme le fait l'écran de revue.
  const save = (input: unknown) =>
    page.evaluate(
      (i) =>
        (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a?: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__
          .invoke("profile_import_save", { input: i })
          .then(
            (r) => ({ ok: r }),
            (e: unknown) => ({ error: e }),
          ),
      input,
    );
  const text = ["firstName", "lastName", "headline", "currentStatus", "field", "careerObjective", "careerSummary", "soughtPositionTypes", "mobility", "availability"];
  const contacts = ["email", "phone", "city", "country", "linkedin", "github", "portfolio", "website"];
  const profile = {
    ...Object.fromEntries(text.map((f) => [f, null])),
    firstName: "Prénom importé",
    headline: "Titre importé fictif",
    contacts: { ...Object.fromEntries(contacts.map((k) => [k, null])), city: "Lille" },
  };
  const experience = {
    kind: "job",
    title: "Expérience importée fictive",
    organization: "Société fictive importée",
    contractType: null,
    startDate: "2021-03",
    endDate: "2023",
    isCurrent: false,
    location: null,
    tools: null,
    items: [{ kind: "mission", text: "Mission importée fictive." }],
  };
  const newSkill = { name: "Compétence importée fictive", category: "it", declaredLevel: null, masteryStatus: "professional", usageContext: null, evidence: [] };
  // « Langue fictive » existe déjà (test des langues) : ignorée, sans erreur, quelle que soit la casse.
  const language = { name: "LANGUE FICTIVE", overallLevel: "B1", listening: null, speaking: null, reading: null, writing: null, certification: null };

  // Une entrée refusée : rien n'est enregistré, pas même l'identité.
  const refused = await save({ profile, experiences: [experience, { ...experience, title: "" }], skills: [newSkill] });
  expect(refused).toEqual({ error: { kind: "validation", field: "importEntry", code: "experiences" } });

  const done = await save({ profile, experiences: [experience], skills: [newSkill], languages: [language] });
  expect(done).toEqual({
    ok: {
      identityFields: 2,
      identityKept: 1,
      education: 0,
      experiences: 1,
      certifications: 0,
      projects: 0,
      skills: 1,
      languages: 0,
      skipped: ["LANGUE FICTIVE"],
    },
  });

  await page.reload();
  await open(page, "Profil");
  await expect(page.getByLabel("Prénom")).toHaveValue("Camille");
  await expect(page.getByLabel("Intitulé professionnel")).toHaveValue("Titre importé fictif");
  await expect(page.getByLabel("Ville")).toHaveValue("Lille");
  const tabs = page.getByRole("navigation", { name: "Rubriques du profil" });
  await tabs.getByRole("link", { name: "Expériences" }).click();
  await expect(page.getByRole("heading", { name: /Expérience importée fictive/ })).toHaveCount(1);
  await tabs.getByRole("link", { name: "Compétences" }).click();
  await expect(page.getByText("Compétence importée fictive")).toBeVisible();
  await tabs.getByRole("link", { name: "Langues" }).click();
  await expect(page.getByRole("heading", { name: /Langue fictive/i })).toHaveCount(1);
});

test("offre d'emploi : enregistrée dans SQLite, texte normalisé, détachée si l'objectif est supprimé", async ({ app }) => {
  const { page } = app;
  await open(page, "Objectifs");
  await page.getByLabel("Intitulé de l'objectif").fill("Objectif fictif L15");
  await page.getByRole("button", { name: "Ajouter" }).click();
  await expect(section(page, "Objectifs enregistrés").getByText("Objectif fictif L15")).toBeVisible();

  await open(page, "Offres");
  await page.getByRole("button", { name: "Coller ou saisir une offre" }).click();
  await page.getByLabel("Intitulé du poste").fill("  Analyste fictif  ");
  await page.getByLabel("Objectif").selectOption({ label: "Objectif fictif L15" });
  await page.getByLabel("Texte de l'offre").fill("Missions\n• <b>Suivre</b> les risques'); DROP TABLE job_offer; --");
  await page.getByRole("button", { name: "Enregistrer l'offre" }).click();
  const offers = page.getByRole("list", { name: "Offres enregistrées" });
  await expect(offers).toContainText("Objectif : Objectif fictif L15");

  await open(page, "Objectifs");
  await page.getByRole("button", { name: "Supprimer l'objectif Objectif fictif L15" }).click();
  await expect(section(page, "Objectifs enregistrés").getByText("Objectif fictif L15")).toHaveCount(0);

  await page.reload();
  await open(page, "Offres");
  await expect(offers.getByRole("heading", { name: "Analyste fictif", exact: true })).toBeVisible();
  await expect(offers).not.toContainText("Objectif :");
  await offers.getByText(/Lire le texte/).click();
  await expect(offers.getByText("<b>Suivre</b> les risques'); DROP TABLE job_offer; --")).toBeVisible();
  // L'offre reste en base : le test suivant vérifie qu'elle est effacée avec le reste.
});

test("exigences d'une offre : analysées, corrigées, relues après rechargement, signalées si le texte change", async ({ app }) => {
  const { page } = app;
  await open(page, "Offres");
  await page.getByRole("link", { name: /Vérifier les exigences de l'offre Analyste fictif/ }).click();
  await page.getByRole("button", { name: "Ajouter une exigence" }).click();
  await page.keyboard.type("Outil fictif'); DROP TABLE job_requirement; --");
  await page.getByRole("button", { name: "Enregistrer la vérification" }).click();
  await expect(page.getByRole("status")).toContainText("Vérification enregistrée.");
  await page.reload();
  await expect(page.getByRole("group", { name: "Outil fictif'); DROP TABLE job_requirement; --" })).toBeVisible();

  await page.getByRole("link", { name: "Toutes mes offres" }).click();
  await expect(page.getByText("1 exigence vérifiée.")).toBeVisible();
  await page.getByRole("button", { name: "Modifier l'offre Analyste fictif" }).click();
  await page.getByLabel("Texte de l'offre").fill("Profil\nExcel obligatoire.");
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(page.getByText("Le texte a changé depuis la vérification des exigences.")).toBeVisible();
  await page.getByRole("link", { name: /Vérifier les exigences/ }).click();
  await expect(page.getByRole("group", { name: "Excel" }).getByLabel("Importance")).toHaveValue("mandatory");
  await expect(page.getByRole("group", { name: /^Outil fictif/ })).toBeVisible();
});

test("correspondance : calculée sur le profil réel, mise à jour quand il change", async ({ app }) => {
  const { page } = app;
  await open(page, "Offres");
  await page.getByRole("link", { name: /Vérifier les exigences de l'offre Analyste fictif/ }).click();
  await page.getByRole("button", { name: "Ajouter une exigence" }).click();
  await page.keyboard.type("Zorglub");
  await page.getByRole("button", { name: "Enregistrer la vérification" }).click();
  await expect(page.getByRole("status")).toContainText("Vérification enregistrée.");
  await page.getByRole("link", { name: "Comparer à mon profil" }).click();
  await expect(page.getByRole("list", { name: "Autres absences" })).toContainText("Zorglub");
  const url = page.url();

  // Déclarée sans justificatif : le rapport passe à « à confirmer », jamais à « directe ».
  await page.evaluate(() =>
    (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a?: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke("skill_create", {
      input: { name: "Zorglub", category: "it", declaredLevel: "expert", masteryStatus: "professional", usageContext: null, evidence: [] },
    }),
  );
  await open(page, "Offres");
  await page.goto(url);
  await expect(page.getByRole("list", { name: "À renforcer ou à confirmer" })).toContainText("Compétence déclarée, sans justificatif valable");

  // Pondérations : enregistrées dans la base, relues après rechargement, refusées si toutes nulles.
  await page.getByText("Régler les pondérations").click();
  await page.getByRole("textbox", { name: "Compétences techniques" }).fill("42");
  await page.getByRole("button", { name: "Enregistrer les pondérations" }).click();
  await expect(page.getByText("Pondérations enregistrées.")).toBeVisible();
  await page.reload();
  await page.getByText("Régler les pondérations").click();
  await expect(page.getByRole("textbox", { name: "Compétences techniques" })).toHaveValue("42");
});

test("CV ciblé : créé depuis l'offre dans SQLite avec le contenu retenu", async ({ app }) => {
  const { page } = app;
  const invoke = (command: string, args?: unknown) =>
    page.evaluate(
      ([c, a]) => (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a?: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke(c as string, a),
      [command, args] as const,
    );
  // Rien de déjà rattaché : une expérience prouve Excel, « Zorglub » reste déclarée sans justificatif.
  await invoke("experience_create", {
    input: { kind: "internship", title: "Stage fictif ciblé", organization: null, contractType: null, startDate: "2025-01", endDate: "2025-06", isCurrent: false, location: null, tools: "Excel", items: [] },
  });
  await invoke("cv_create", { input: { title: "CV fictif de départ", targetId: null, template: "ats_minimal", start: "empty" } });
  const [offer] = (await invoke("job_offer_list")) as Array<{ id: string; title: string }>;
  await page.goto(page.url().replace(/#.*$/, `#/offres/${offer?.id}/cv`));
  await page.getByLabel("Partir de").selectOption({ label: "CV fictif de départ" });
  await expect(section(page, "Ce que ce CV ne montrera pas")).toContainText("Zorglub");
  await page.getByRole("group", { name: "Ajouter « Stage fictif ciblé » dans Expériences" }).getByRole("radio", { name: "Accepter" }).check();
  await page.getByLabel("Titre du CV").fill("CV fictif ciblé");
  await page.getByRole("button", { name: "Créer ce CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "CV fictif ciblé" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Page 1 de l'aperçu du CV" })).toHaveAttribute("src", /^data:image\/svg\+xml/);

  const id = page.url().split("/").at(-1);
  type Cv = { offer: { id: string } | null; sections: Array<{ kind: string; entries: unknown[] }> };
  const cv = (await invoke("cv_get", { id })) as Cv;
  expect(cv.offer?.id).toBe(offer?.id);
  expect(cv.sections.filter((s) => s.entries.length > 0).map((s) => [s.kind, s.entries.length])).toEqual([["experience", 1]]);

  // Contrôle face à l'offre (L21), puis rapport figé avec la version dans SQLite.
  const ats = page.getByRole("region", { name: "Contrôle ATS" });
  await expect(ats.getByLabel("Comparer à l'offre")).toHaveValue(offer?.id ?? "");
  await expect(ats.getByRole("list", { name: "À justifier d'abord" })).toContainText("Zorglub");
  const versions = section(page, "Versions enregistrées");
  await versions.getByLabel("Nom de la version").fill("Version contrôlée");
  await versions.getByRole("button", { name: "Enregistrer une version" }).click();
  await expect(versions.getByRole("listitem")).toHaveCount(1);
  const [version] = (await invoke("cv_version_list", { cvId: id })) as Array<{ id: string }>;
  const { report } = (await invoke("cv_version_get", { id: version?.id })) as { report: { offer: { title: string }; keywords: { score: number; terms: Array<{ term: string; state: string }> } } };
  expect(report.offer.title).toBe(offer?.title);
  expect(report.keywords.terms.find((t) => t.term === "Zorglub")?.state).toBe("unproven");
  await versions.getByRole("button", { name: "Afficher la version Version contrôlée" }).click();
  await expect(ats.getByText(/Rapport enregistré avec cette version/)).toBeVisible();
});

test("parcours guidé : étapes lues dans SQLite, marques gardées après rechargement", async ({ app }) => {
  const { page } = app;
  await open(page, "Parcours guidé");
  const [offer] = (await page.evaluate(() => (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke("job_offer_list"))) as Array<{ id: string }>;
  await page.getByLabel("Offre", { exact: true }).selectOption(offer?.id ?? "");
  // Exigences vérifiées et CV ciblé créé plus haut : les étapes 1, 3, 4 et 6 sont faites.
  const steps = page.getByRole("list", { name: "Étapes du parcours" });
  for (const n of [1, 3, 4, 6]) await expect(steps.getByRole("listitem").nth(n - 1)).toContainText("— faite");
  await steps.getByRole("checkbox", { name: "J'ai terminé l'étape 5" }).check();
  await page.reload();
  await expect(steps.getByRole("checkbox", { name: "J'ai terminé l'étape 5" })).toBeChecked();
  await expect(page.getByRole("status")).toContainText("5 faites");
});

test("candidatures : liée à l'offre et à la version envoyée dans SQLite, historique des statuts, lien refusé s'il n'est pas http(s)", async ({ app }) => {
  const { page } = app;
  await open(page, "Candidatures");
  await page.getByRole("button", { name: "Ajouter une candidature" }).click();
  const form = page.getByRole("region", { name: "Nouvelle candidature" });
  const valueOf = async (select: string, text: string) => (await form.getByLabel(select).locator("option", { hasText: text }).first().getAttribute("value")) ?? "";
  await form.getByLabel("Offre liée").selectOption(await valueOf("Offre liée", "Analyste fictif"));
  await expect(form.getByLabel("Poste")).toHaveValue("Analyste fictif");
  await form.getByLabel("Entreprise").fill("Société fictive");
  await form.getByLabel("CV envoyé").selectOption(await valueOf("CV envoyé", "Version contrôlée"));
  await form.getByLabel("Lien de l'offre").fill("https://exemple.fr/offres/42");
  await form.getByLabel("Statut").selectOption({ label: "Envoyée" });
  await form.getByLabel("Date de candidature").fill("2026-12-01");
  await form.getByRole("button", { name: "Enregistrer la candidature" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Candidature enregistrée." })).toBeVisible();

  await page.reload();
  const row = page.getByRole("row").filter({ hasText: "Analyste fictif" });
  await row.getByRole("button", { name: /^Modifier la candidature/ }).click();
  await page.getByRole("region", { name: /^Modifier la candidature/ }).getByLabel("Statut").selectOption({ label: "Entretien" });
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(row).toContainText("Entretien");
  await row.getByText("Détails").click();
  await expect(row.getByRole("listitem")).toHaveCount(2);
  await row.getByRole("link", { name: /— Version contrôlée$/ }).click();
  await expect(page.getByText(/Version « Version contrôlée » du .* : contenu figé/)).toBeVisible();

  // Rust refait les contrôles : une adresse qui n'est pas http(s) est refusée.
  const refused = await page.evaluate(() =>
    (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__
      .invoke("application_create", { input: { company: "S", position: "P", status: "sent", offerUrl: "file:///C:/Windows" } })
      .catch((e: unknown) => e),
  );
  expect(refused).toEqual({ kind: "validation", field: "offerUrl", code: "format" });

  // L25 : lien ouvert par Rust après relecture en base (aucun navigateur pendant les tests), Kanban.
  await open(page, "Candidatures");
  const again = page.getByRole("row").filter({ hasText: "Analyste fictif" });
  await again.getByText("Détails").click();
  await again.getByRole("button", { name: /^Ouvrir l'offre/ }).click();
  await expect(again.getByText("Lien ouvert dans votre navigateur.")).toBeVisible();
  await page.getByRole("radio", { name: "Kanban, par statut" }).check();
  await page.getByLabel(/^Statut de Analyste fictif/).selectOption("offer_received");
  await expect(page.getByRole("region", { name: /^Offre reçue / })).toContainText("Analyste fictif");
  await page.reload();
  await expect(page.getByRole("region", { name: /^Offre reçue / })).toContainText("Analyste fictif");
  await page.getByRole("radio", { name: "Tableau" }).check();
});

test("suppression totale : refusée sans le mot exact, puis base vide", async ({ app }) => {
  const { page } = app;
  const invoke = (command: string, args?: unknown) =>
    page.evaluate(
      ([c, a]) =>
        (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a?: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__
          .invoke(c as string, a)
          .then(
            (r) => ({ ok: r }),
            (e: unknown) => ({ error: e }),
          ),
      [command, args] as const,
    );
  // Rust revérifie le mot, et refuse de restaurer sans sauvegarde contrôlée.
  expect(await invoke("data_delete_all", { confirmation: "supprimer" })).toEqual({ error: { kind: "validation", field: "confirmation", code: "mismatch" } });
  expect(await invoke("backup_restore")).toEqual({ error: { kind: "not_found" } });
  expect(await invoke("backup_check", { passphrase: null })).toEqual({ error: { kind: "not_found" } });

  expect(await invoke("job_offer_list")).toMatchObject({ ok: [{ title: "Analyste fictif" }] });
  await open(page, "Paramètres");
  await section(page, "Vos données").getByRole("button", { name: "Supprimer toutes mes données…" }).click();
  await page.getByRole("dialog").getByLabel(/saisissez SUPPRIMER/).fill("SUPPRIMER");
  await page.getByRole("dialog").getByRole("button", { name: "Tout supprimer" }).click();
  await expect(section(page, "Vos données").getByText(/Toutes vos données ont été supprimées/)).toBeVisible();

  await page.reload();
  await open(page, "Profil");
  await expect(page.getByLabel("Prénom")).toHaveValue("");
  expect(await invoke("experience_list")).toEqual({ ok: [] });
  expect(await invoke("job_offer_list")).toEqual({ ok: [] });
  expect(await invoke("application_list")).toEqual({ ok: [] });
  // La base vide reste utilisable.
  expect(await invoke("skill_create", { input: { name: "Après suppression", category: "it", declaredLevel: null, masteryStatus: "theoretical", usageContext: null, evidence: [] } })).toHaveProperty("ok");
});

test("les données réelles de l'utilisateur n'ont pas été touchées", () => {
  const after = existsSync(userDb) ? statSync(userDb).mtimeMs : null;
  expect(after).toBe(userDbBefore);
});

test("fermeture de la fenêtre : la dernière modification d'un CV est enregistrée avant de quitter", async ({ app }) => {
  const { page } = app;
  await open(page, "Mes CV");
  await page.getByLabel("Titre du CV").fill("CV fictif à fermer");
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(section(page, "Aperçu")).toBeVisible();
  // Vraie demande de fermeture de Windows (WM_CLOSE) à la fenêtre principale, sans attendre le délai de 0,8 s.
  // Pas `taskkill` : il s'adresse parfois à une fenêtre interne, et la demande se perd. PowerShell est prêt d'avance.
  const closer = spawn("powershell", ["-NoProfile", "-Command", `$p = Get-Process -Id ${app.pid}; $null = $p.MainWindowHandle; 'pret'; $null = [Console]::In.ReadLine(); $p.CloseMainWindow()`]);
  await new Promise((resolve) => closer.stdout.once("data", resolve));
  await section(page, "Informations générales").getByLabel("Titre du CV").fill("Modifié juste avant la fermeture");
  closer.stdin.end("\n");
  const running = () => spawnSync("tasklist", ["/FI", `PID eq ${app.pid}`], { encoding: "utf8" }).stdout.includes("cv-strategist");
  await expect.poll(running, { timeout: 10_000 }).toBe(false);
  const db = new DatabaseSync(join(app.dataDir, "cv-strategist.db"), { readOnly: true });
  const titles = db.prepare("SELECT title FROM cv_document").all().map((r) => r.title);
  db.close();
  expect(titles).toContain("Modifié juste avant la fermeture");
  // Dernier test de la série : l'application est fermée. La base réelle est contrôlée une dernière fois.
  expect(existsSync(userDb) ? statSync(userDb).mtimeMs : null).toBe(userDbBefore);
});
