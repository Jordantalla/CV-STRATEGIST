import { createCv, fillProfile, ITEM_B, rubric } from "./cvHelpers";
import { expect, IpcErrorFor, section, test } from "./setup";

test("créer un CV à partir de tout le profil : chaque entrée est dans sa rubrique, l'aperçu s'affiche", async ({ page, backend }) => {
  fillProfile(backend);
  await page.goto("/#/cv");
  await expect(page.getByText("Aucun CV pour le moment.")).toBeVisible();
  await createCv(page);

  await expect(page.getByRole("navigation", { name: /principal/i }).getByRole("link", { name: "Mes CV" })).toHaveAttribute("aria-current", "true");
  await expect(rubric(page, "Expériences").getByRole("list", { name: "Expériences sur ce CV" }).getByRole("listitem")).toHaveCount(1);
  // Le projet saisi comme expérience est proposé dans « Projets » (D-021).
  await expect(rubric(page, "Projets").getByRole("list", { name: "Projets sur ce CV" })).toContainText("Laboratoire fictif");
  await expect(page.getByRole("img", { name: "Page 1 de l'aperçu du CV" })).toBeVisible();

  const data = (backend.callsOf("cv_preview").at(-1) as { data: { person: unknown; sections: Array<{ title: string }> } }).data;
  expect(data.person).toEqual({ name: "Camille Exemple", headline: "Analyste GRC junior", contacts: ["camille@example.org", "Lyon"] });
  expect(data.sections.map((s) => s.title)).toEqual(["Profil", "Expérience professionnelle", "Projets", "Compétences"]);

  await page.getByRole("link", { name: "Tous mes CV" }).click();
  await expect(page.getByRole("link", { name: "CV Analyste GRC — Stage" })).toBeVisible();
});

test("choisir les rubriques, les entrées, les éléments et les coordonnées : enregistré automatiquement", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);

  // Coordonnées : GitHub ajouté, ville retirée.
  const contacts = section(page, "Coordonnées affichées");
  await contacts.getByRole("checkbox", { name: "GitHub" }).check();
  await contacts.getByRole("checkbox", { name: "Ville" }).uncheck();

  // Élément masqué, puis expérience retirée et rajoutée.
  const exp = rubric(page, "Expériences");
  await exp.getByText("Éléments affichés : 2 sur 2").click();
  await exp.getByRole("checkbox", { name: "Résultat fictif B" }).uncheck();
  await expect(exp.getByText("Éléments affichés : 1 sur 2")).toBeVisible();

  const skills = rubric(page, "Compétences");
  await skills.getByRole("button", { name: "Retirer Analyse de risques du CV" }).click();
  await expect(skills.getByRole("heading", { level: 4, name: "Sur ce CV (0)" })).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "« Analyse de risques » retiré du CV." })).toBeAttached();
  await skills.getByRole("button", { name: "Ajouter Analyse de risques au CV" }).click();
  await expect(skills.getByRole("heading", { level: 4, name: "Sur ce CV (1)" })).toBeVisible();

  // Rubriques : Projets masqués, Compétences remontées d'un cran, titre modifié.
  await rubric(page, "Projets").getByRole("checkbox", { name: "Afficher la rubrique Projets sur ce CV" }).uncheck();
  await skills.getByRole("button", { name: "Monter la rubrique Compétences" }).click();
  await expect(page.getByRole("button", { name: "Monter la rubrique Compétences" })).toBeFocused();
  await rubric(page, "Compétences").getByLabel("Titre sur le CV").fill("Savoir-faire");
  // En tête de liste, « Monter » ne fait rien et reste focalisable.
  await page.getByRole("button", { name: "Monter la rubrique Présentation" }).press("Enter");
  await expect(page.getByRole("button", { name: "Monter la rubrique Présentation" })).toHaveAttribute("aria-disabled", "true");

  await expect(page.getByText(/^Enregistré à \d\d:\d\d$/)).toBeVisible();

  const input = (backend.callsOf("cv_save").at(-1) as { input: { contacts: string[]; sections: Array<{ kind: string; title: string; included: boolean; entries: Array<{ hiddenItems: string[] }> }> } }).input;
  expect(input.contacts).toEqual(["email", "phone", "linkedin", "github"]);
  expect(input.sections.map((s) => s.kind)).toEqual(["summary", "experience", "education", "projects", "skills", "certifications", "languages"]);
  const byKind = Object.fromEntries(input.sections.map((s) => [s.kind, s]));
  expect(byKind.projects?.included).toBe(false);
  expect(byKind.skills?.title).toBe("Savoir-faire");
  expect(byKind.experience?.entries[0]?.hiddenItems).toEqual([ITEM_B]);

  // L'aperçu suit : Projets absents, Compétences renommées, ville absente.
  const data = (backend.callsOf("cv_preview").at(-1) as { data: { person: { contacts: string[] }; sections: Array<{ title: string }> } }).data;
  expect(data.person.contacts).toEqual(["camille@example.org", "github.com/exemple"]);
  expect(data.sections.map((s) => s.title)).not.toContain("Projets");
  expect(data.sections.map((s) => s.title)).toContain("Savoir-faire");
});

test("annuler / rétablir (boutons et Ctrl+Z / Ctrl+Y) ; une saisie s'annule d'un bloc ; quitter un CV invalide demande confirmation", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  const undo = page.getByRole("button", { name: "Annuler", exact: true });
  const redo = page.getByRole("button", { name: "Rétablir" });
  await expect(undo).toBeDisabled();
  await expect(page.getByText("Tout est enregistré")).toBeVisible();

  const github = section(page, "Coordonnées affichées").getByRole("checkbox", { name: "GitHub" });
  await github.check();
  await undo.click();
  await expect(github).not.toBeChecked();
  await expect(page.getByRole("status").filter({ hasText: "Modification annulée." })).toBeAttached();
  await redo.click();
  await expect(github).toBeChecked();

  // Une saisie continue forme une seule étape ; Ctrl+Z dans le champ l'annule entièrement.
  const title = page.getByLabel("Titre du CV");
  await title.fill("CV Analyste GRC — Stage A");
  await title.pressSequentially("BC", { delay: 50 });
  await expect(title).toHaveValue("CV Analyste GRC — Stage ABC");
  await title.press("Control+z");
  await expect(title).toHaveValue("CV Analyste GRC — Stage");
  await title.press("Control+y");
  await expect(title).toHaveValue("CV Analyste GRC — Stage ABC");

  // Enregistré automatiquement, sans bouton ; la réponse n'écrase pas le brouillon.
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  const saved = (backend.callsOf("cv_save").at(-1) as { input: { title: string; contacts: string[] } }).input;
  expect(saved.title).toBe("CV Analyste GRC — Stage ABC");
  expect(saved.contacts).toContain("github");
  await expect(page.getByRole("heading", { level: 1, name: "CV Analyste GRC — Stage ABC" })).toBeVisible();

  // Un titre vide n'est pas enregistré : quitter demande confirmation.
  await title.fill("");
  await expect(page.getByRole("alert").filter({ hasText: "Non enregistré : corrigez les champs signalés." })).toBeVisible();
  await page.getByRole("link", { name: "Profil", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Quitter sans enregistrer ?" })).toBeVisible();
  await page.getByRole("button", { name: "Rester sur la page" }).click();
  await undo.click();
  await expect(title).toHaveValue("CV Analyste GRC — Stage ABC");
  await page.getByRole("link", { name: "Profil", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profil" })).toBeVisible();
});

test("un échec d'enregistrement est signalé, sans boucle ; « Réessayer » relance", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  const ok = backend.handlerOf("cv_save");
  backend.on("cv_save", IpcErrorFor({ kind: "storage" }));
  await section(page, "Coordonnées affichées").getByRole("checkbox", { name: "GitHub" }).check();
  const alert = page.getByRole("alert").filter({ hasText: "Non enregistré" });
  await expect(alert).toBeVisible();
  const failures = backend.callsOf("cv_save").length;
  await page.waitForTimeout(1500);
  expect(backend.callsOf("cv_save")).toHaveLength(failures);
  if (ok) backend.on("cv_save", ok);
  await alert.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
});

test("mise en page : réglages, saut de page et glisser-déposer suivent l'aperçu et sont enregistrés", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  const layout = section(page, "Mise en page");
  await layout.getByLabel("Taille du texte").selectOption({ label: "11,5 pt" });
  await layout.getByLabel("Marges").selectOption({ label: "Réduites (15 mm)" });
  await layout.getByLabel("Police du texte").selectOption("serif");
  await layout.getByLabel("Nombre de pages visé").selectOption("1");
  await layout.getByRole("radio", { name: "Aéré" }).check();
  // Pastilles de couleur : on clique l'étiquette visible ; le bouton radio (nommé) suit.
  await layout.locator("label", { hasText: "Bordeaux" }).click();
  await expect(layout.getByRole("radio", { name: "Bordeaux" })).toBeChecked();
  const expected = { fontSize: 11.5, marginMm: 15, accent: "#7a2335", bodyFont: "serif", spacing: "airy", maxPages: 1 };
  type Sent = { data: { layout: unknown; sections: Array<{ title: string; breakBefore?: boolean }> } } | undefined;
  const lastPreview = () => (backend.callsOf("cv_preview").at(-1) as Sent)?.data;
  await expect.poll(() => lastPreview()?.layout).toEqual(expected);

  await rubric(page, "Compétences").getByRole("checkbox", { name: "Commencer cette rubrique sur une nouvelle page" }).check();
  await expect.poll(() => lastPreview()?.sections.find((s) => s.title === "Compétences")?.breakBefore).toBe(true);

  // Glisser-déposer par la poignée : Langues avant Certifications. Les événements de glissement
  // sont envoyés directement (la souris simulée ne déclenche pas le glissement natif si la page défile) ;
  // le geste réel à la souris est vérifié dans l'application.
  const transfer = await page.evaluateHandle(() => new DataTransfer());
  await rubric(page, "Langues").locator("[draggable=true]").first().dispatchEvent("dragstart", { dataTransfer: transfer });
  const certifications = rubric(page, "Certifications");
  await certifications.dispatchEvent("dragover", { dataTransfer: transfer });
  await expect(certifications).toHaveClass(/shadow-\[0_-3px/); // repère de dépôt au-dessus
  await certifications.dispatchEvent("drop", { dataTransfer: transfer });
  const rubrics = page.getByRole("list", { name: "Rubriques du CV" }).getByRole("heading", { level: 3 });
  await expect(rubrics).toHaveText(["Présentation", "Expériences", "Formations", "Projets", "Langues", "Certifications", "Compétences"]);
  await expect(page.getByRole("status").filter({ hasText: "Rubrique « Langues » déplacée en position 5." })).toBeAttached();

  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  const input = (backend.callsOf("cv_save").at(-1) as { input: { layout: unknown; sections: Array<{ kind: string; pageBreakBefore: boolean }> } }).input;
  expect(input.layout).toEqual(expected);
  expect(input.sections.map((x) => x.kind).slice(4)).toEqual(["languages", "certifications", "skills"]);
  expect(input.sections[6]).toMatchObject({ kind: "skills", pageBreakBefore: true });

  // Une page peu remplie avant la suivante est signalée.
  backend.on("cv_preview", () => ({
    pages: ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>'],
    issues: [{ code: "sparse_page", page: 1, fill_ratio: 0.32 }],
    stats: { pageCount: 2, compileMs: 9, svgMs: 3 },
  }));
  await layout.getByRole("radio", { name: "Serré" }).check();
  await expect(page.getByText("La page 1 n'est remplie qu'à 32 % avant la page suivante : vérifiez les sauts de page.")).toBeVisible();
});

test("titres obligatoires : CV et rubriques ; un CV vide propose d'ajouter depuis le profil", async ({ page, backend }) => {
  fillProfile(backend);
  await page.goto("/#/cv");
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(page.getByText("Donnez un titre à ce CV, pour le retrouver")).toBeVisible();
  expect(backend.callsOf("cv_create")).toHaveLength(0);

  await createCv(page, "Un CV vide");
  const exp = rubric(page, "Expériences");
  await expect(exp.getByText("Aucune entrée choisie : la rubrique ne s'affichera pas.")).toBeVisible();
  await expect(rubric(page, "Formations").getByRole("link", { name: "Ajouter dans Formations" })).toHaveAttribute("href", "#/profil/formations");
  await exp.getByRole("button", { name: "Ajouter Technicien support — Société fictive au CV" }).click();

  await exp.getByLabel("Titre sur le CV").fill("  ");
  await expect(page.getByRole("alert").filter({ hasText: "corrigez les champs signalés" })).toBeVisible();
  await expect(exp.getByText("Donnez un titre à cette rubrique.")).toBeVisible();
  await page.waitForTimeout(1200);
  expect(backend.callsOf("cv_save")).toHaveLength(0);
});

test("l'objectif choisi propose le titre ; supprimer un CV demande confirmation", async ({ page, backend }) => {
  fillProfile(backend);
  await page.goto("/#/objectifs");
  await page.getByLabel("Intitulé de l'objectif").fill("Assistant RSSI");
  await page.getByRole("button", { name: "Ajouter" }).click();
  await page.goto("/#/cv");
  await page.getByLabel("Objectif visé").selectOption({ label: "Assistant RSSI" });
  await expect(page.getByLabel("Titre du CV")).toHaveValue("CV Assistant RSSI");
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "CV Assistant RSSI" })).toBeVisible();

  await page.getByRole("link", { name: "Tous mes CV" }).click();
  await expect(page.getByText("Objectif : Assistant RSSI")).toBeVisible();
  await page.getByRole("button", { name: "Supprimer le CV CV Assistant RSSI" }).click();
  const dialog = page.getByRole("dialog", { name: "Supprimer ce CV ?" });
  await expect(dialog).toContainText("Votre profil n'est pas modifié.");
  await dialog.getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Aucun CV pour le moment.")).toBeVisible();
});

test("sans nom dans le profil, l'aperçu explique quoi faire ; un CV inexistant est signalé", async ({ page }) => {
  await createCv(page);
  await expect(page.getByText("Votre nom n'est pas renseigné")).toBeVisible();
  await expect(page.getByRole("link", { name: "Indiquez-le dans Identité" })).toHaveAttribute("href", "#/profil");

  await page.goto("/#/cv/0193f000-0000-7000-a000-999999999999");
  await expect(page.getByRole("heading", { level: 1, name: "CV introuvable" })).toBeVisible();
});

test("modèles : Junior à la création range formation et projets d'abord ; Moderne avertit ; le choix est enregistré", async ({ page, backend }) => {
  fillProfile(backend);
  await page.goto("/#/cv");
  await expect(page.getByRole("radio", { name: "ATS minimaliste (recommandé)" })).toBeChecked();
  await page.getByLabel("Titre du CV").fill("CV Junior");
  await page.getByRole("radio", { name: "Étudiant / Junior" }).check();
  await page.getByRole("button", { name: "Créer le CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "CV Junior" })).toBeVisible();

  const rubrics = page.getByRole("list", { name: "Rubriques du CV" }).getByRole("heading", { level: 3 });
  await expect(rubrics).toHaveText(["Présentation", "Formations", "Projets", "Expériences", "Compétences", "Certifications", "Langues"]);
  await expect(page.getByRole("radio", { name: "Étudiant / Junior" })).toBeChecked();
  const lastPreview = () => (backend.callsOf("cv_preview").at(-1) as { data: { template: string } } | undefined)?.data.template;
  await expect.poll(lastPreview).toBe("junior");

  // Ordre conseillé : proposé seulement quand l'ordre s'en écarte.
  const arrange = page.getByRole("button", { name: "Ranger les rubriques dans cet ordre" });
  await expect(arrange).toHaveCount(0);
  await page.getByRole("list", { name: "Rubriques du CV" }).getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name: "Formations" }) }).first().getByRole("button", { name: "Descendre" }).first().click();
  await expect(arrange).toBeVisible();
  await arrange.click();
  await expect(rubrics.nth(1)).toHaveText("Formations");
  await expect(page.getByRole("status").filter({ hasText: "ordre conseillé" })).toHaveCount(1);

  // Moderne : avertissement de compatibilité, aperçu mis à jour, puis enregistrement.
  const warning = page.getByText(/certains plus anciens peuvent mélanger l'ordre du texte/);
  await expect(warning).toHaveCount(0);
  await page.getByRole("radio", { name: "Professionnel moderne" }).check();
  await expect(warning).toBeVisible();
  await expect.poll(lastPreview).toBe("modern");
  await expect(arrange).toHaveCount(0); // Moderne ne conseille aucun ordre
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  expect((backend.callsOf("cv_save").at(-1) as { input: { template: string } }).input.template).toBe("modern");

  await page.getByRole("link", { name: "Tous mes CV" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "CV Junior" })).toContainText("Professionnel moderne");
});

test("dupliquer : depuis la liste et depuis l'écran du CV, une copie indépendante s'ouvre", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  await section(page, "Mise en page").getByRole("radio", { name: "Aéré" }).check();
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();

  await page.getByRole("button", { name: "Dupliquer ce CV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Copie de CV Analyste GRC — Stage" })).toBeVisible();
  await expect(section(page, "Mise en page").getByRole("radio", { name: "Aéré" })).toBeChecked();
  // La copie se modifie sans toucher l'original.
  await page.getByLabel("Titre du CV").fill("CV Analyste GRC — CDI junior");
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "CV Analyste GRC — CDI junior" })).toBeVisible();

  await page.getByRole("link", { name: "Tous mes CV" }).click();
  const list = page.getByRole("list", { name: "CV enregistrés" });
  await expect(list.getByRole("link")).toHaveText(["CV Analyste GRC — CDI junior", "CV Analyste GRC — Stage"]);
  await list.getByRole("button", { name: "Dupliquer le CV CV Analyste GRC — Stage" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Copie de CV Analyste GRC — Stage" })).toBeVisible();
  expect(backend.callsOf("cv_duplicate")).toHaveLength(2);
});

test("versions : enregistrer, afficher figée (exports sur la version), restaurer puis annuler, supprimer", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  const versions = section(page, "Versions enregistrées");
  await expect(versions.getByText("Aucune version enregistrée pour ce CV.")).toBeVisible();

  // Nom obligatoire.
  await versions.getByLabel("Nom de la version").fill("");
  await versions.getByRole("button", { name: "Enregistrer une version" }).click();
  await expect(versions.getByText("Nommez cette version")).toBeVisible();
  expect(backend.callsOf("cv_version_create")).toHaveLength(0);

  await versions.getByLabel("Nom de la version").fill("Envoyée à Société fictive");
  await versions.getByRole("button", { name: "Enregistrer une version" }).click();
  await expect(versions.getByRole("list", { name: "Versions de ce CV" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("status").filter({ hasText: "Version « Envoyée à Société fictive » enregistrée." })).toBeAttached();
  const sent = backend.callsOf("cv_version_create").at(-1) as { input: { render: { layout: { accent: string } } } };
  expect(sent.input.render.layout.accent).toBe("#1f4e79");

  // Le CV change ensuite : la version garde l'ancienne mise en page et l'ancien contenu.
  await section(page, "Mise en page").locator("label", { hasText: "Bordeaux" }).click();
  await rubric(page, "Projets").getByRole("checkbox", { name: "Afficher la rubrique Projets sur ce CV" }).uncheck();
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  // Pendant un enregistrement en attente, une version ne peut pas être prise.
  await section(page, "Mise en page").getByRole("radio", { name: "Serré" }).check();
  await expect(versions.getByRole("button", { name: "Enregistrer une version" })).toBeDisabled();
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();

  type Sent = { data: { layout: { accent: string }; sections: Array<{ title: string }> } } | undefined;
  const lastPreview = () => (backend.callsOf("cv_preview").at(-1) as Sent)?.data;
  await versions.getByRole("button", { name: "Afficher la version Envoyée à Société fictive" }).click();
  const preview = section(page, "Aperçu");
  await expect(preview.getByText(/Version « Envoyée à Société fictive » du .* contenu figé/)).toBeVisible();
  await expect.poll(() => lastPreview()?.layout.accent).toBe("#1f4e79");
  expect(lastPreview()?.sections.map((s) => s.title)).toContain("Projets");
  await preview.getByRole("button", { name: "Exporter en PDF" }).click();
  const exported = backend.callsOf("cv_export_pdf").at(-1) as { data: { layout: { accent: string } }; fileName: string };
  expect(exported.data.layout.accent).toBe("#1f4e79");
  expect(exported.fileName).toBe("Camille Exemple - CV Analyste GRC — Stage (Envoyée à Société fictive)");
  await preview.getByRole("button", { name: "Revenir au CV en cours" }).click();
  await expect.poll(() => lastPreview()?.layout.accent).toBe("#7a2335");

  // Restaurer : sélection et mise en page reviennent ; Ctrl+Z annule la restauration.
  await versions.getByRole("button", { name: "Restaurer la version Envoyée à Société fictive" }).click();
  await expect(page.getByText(/Version « Envoyée à Société fictive » restaurée/).first()).toBeVisible();
  await expect(section(page, "Mise en page").getByRole("radio", { name: "Bleu encre" })).toBeChecked();
  await expect(rubric(page, "Projets").getByRole("checkbox", { name: "Afficher la rubrique Projets sur ce CV" })).toBeChecked();
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  expect((backend.callsOf("cv_save").at(-1) as { input: { layout: { accent: string } } }).input.layout.accent).toBe("#1f4e79");
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(section(page, "Mise en page").getByRole("radio", { name: "Bordeaux" })).toBeChecked();

  // Supprimer : confirmation, puis la liste se vide.
  await versions.getByRole("button", { name: "Supprimer la version Envoyée à Société fictive" }).click();
  const dialog = page.getByRole("dialog", { name: "Supprimer cette version ?" });
  await expect(dialog).toContainText("Le CV n'est pas modifié.");
  await dialog.getByRole("button", { name: "Supprimer" }).click();
  await expect(versions.getByText("Aucune version enregistrée pour ce CV.")).toBeVisible();
});

test("restaurer une version dont des éléments ont été supprimés du profil le signale", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  const versions = section(page, "Versions enregistrées");
  await versions.getByLabel("Nom de la version").fill("Avant ménage");
  await versions.getByRole("button", { name: "Enregistrer une version" }).click();
  await expect(versions.getByRole("listitem")).toHaveCount(1);
  // La compétence disparaît du profil (côté base) ; on recharge l'écran.
  backend.skills = [];
  await page.reload();
  await section(page, "Versions enregistrées").getByRole("button", { name: "Restaurer la version Avant ménage" }).click();
  await expect(page.getByText(/1 élément supprimé du profil depuis n'a pas été repris/).first()).toBeVisible();
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
  const saved = (backend.callsOf("cv_save").at(-1) as { input: { sections: Array<{ kind: string; entries: unknown[] }> } }).input;
  expect(saved.sections.find((s) => s.kind === "skills")?.entries).toEqual([]);
});

test("renommer un CV : l'enregistrement automatique ne sort pas du champ en cours de saisie", async ({ page, backend }) => {
  fillProfile(backend);
  await createCv(page);
  const field = section(page, "Informations générales").getByLabel("Titre du CV");
  await field.fill("Nouveau titre");
  await expect(page.getByRole("heading", { level: 1, name: "Nouveau titre" })).toBeVisible();
  await expect(field).toBeFocused();
});
