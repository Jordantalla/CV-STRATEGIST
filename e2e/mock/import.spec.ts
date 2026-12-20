import { bytes, expect, fixture, IpcErrorFor, section, test } from "./setup";

const EMPTY_PAGE_PDF = new TextEncoder().encode(`%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >> endobj
trailer << /Root 1 0 R >>
%%EOF`);

test("import annulé", async ({ page }) => {
  await page.goto("/#/importer");
  const panel = section(page, /Import d'un CV/);
  await panel.getByRole("button", { name: "Importer un CV…" }).click();
  await expect(panel.getByText("Import annulé.")).toBeVisible();
});

/** CV Word fictif : en-tête, expérience, formation sans établissement, compétences, langues, loisirs. */
const WORD_CV = {
  kind: "docx",
  fileName: "mon-cv.docx",
  size: 11_000,
  paragraphs: [
    { text: "Zoé Martin", heading: 1, listItem: false },
    { text: "Analyste conformité", heading: null, listItem: false },
    { text: "zoe.martin@example.org · 06 00 00 00 12 · Lille", heading: null, listItem: false },
    { text: "Expérience", heading: 2, listItem: false },
    { text: "Chargée de conformité — Société fictive Rhô | mars 2022 – aujourd'hui", heading: null, listItem: false },
    { text: "Suivi des contrôles de conformité.", heading: null, listItem: true },
    { text: "Formation", heading: 2, listItem: false },
    { text: "Master Droit des affaires", heading: null, listItem: false },
    { text: "2019 – 2021", heading: null, listItem: false },
    { text: "Compétences", heading: 2, listItem: false },
    { text: "Outils : Excel, SQL", heading: null, listItem: false },
    { text: "Langues", heading: 2, listItem: false },
    { text: "Anglais : C1", heading: null, listItem: false },
    { text: "Loisirs", heading: 2, listItem: false },
    { text: "Randonnée", heading: null, listItem: false },
  ],
};

test("import Word : revue, correction, choix des éléments, enregistrement en une fois", async ({ page, backend }) => {
  backend.on("cv_import_pick", () => WORD_CV);
  backend.profile = { ...backend.profile, firstName: "Zoé", contacts: { ...(backend.profile.contacts as object), email: "deja@example.org" } };
  backend.handlerOf("skill_create")?.({ input: { name: "sql", category: "it", declaredLevel: null, masteryStatus: "project", usageContext: null, evidence: [] } });
  await page.goto("/#/importer");
  await section(page, /Import d'un CV/).getByRole("button", { name: "Importer un CV…" }).click();
  await expect(page.getByText("mon-cv.docx — Word (.docx), 11 ko")).toBeVisible();

  // Identité : les valeurs déjà présentes sont conservées et montrées à part.
  const identity = section(page, /Identité et coordonnées/);
  await expect(identity.getByLabel("Nom (facultatif)")).toHaveValue("Martin");
  await expect(identity.getByLabel("Prénom (facultatif)")).toHaveCount(0);
  await expect(identity.getByText("deja@example.org")).toBeVisible();
  await expect(identity.getByText(/le CV indique « zoe\.martin@example\.org »/)).toBeVisible();

  // Expérience : proposée et modifiable.
  const experiences = section(page, /Expériences \(1 sur 1/);
  await expect(experiences.getByLabel("Intitulé du poste")).toHaveValue("Chargée de conformité");
  await experiences.getByLabel("Intitulé du poste").fill("Chargée de conformité réglementaire");

  // Formation sans établissement : signalée, et bloquante tant qu'elle est cochée.
  const education = section(page, /Formations/);
  await expect(education.getByText(/À vérifier :.*Établissement introuvable/)).toBeVisible();
  await page.getByRole("button", { name: "Enregistrer dans mon profil" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "à corriger" })).toContainText("1 élément(s) à corriger");
  await expect(section(page, /Formations/).getByText("Indiquez l'établissement")).toBeVisible();
  await expect(education.getByLabel("Établissement")).toBeFocused();
  await education.getByLabel("Établissement").fill("Université fictive de Lille");

  // Compétence déjà présente : non proposée ; une autre est écartée.
  const skills = section(page, /Compétences/);
  await expect(skills.getByText("Déjà présente dans votre profil")).toBeVisible();
  await skills.getByRole("checkbox", { name: /Importer « Excel »/ }).uncheck();

  // Rubrique sans équivalent : listée, non importée.
  await expect(section(page, /Non repris/).getByText("Randonnée")).toBeVisible();

  await page.getByRole("button", { name: "Enregistrer dans mon profil" }).click();
  await expect(page.getByRole("status")).toContainText("Import de « mon-cv.docx » enregistré dans votre profil.");
  await expect(page.getByRole("status")).toContainText("Ajouté : 1 expérience, 1 formation, 1 langue.");
  await expect(page.getByRole("status")).toContainText("1 valeur déjà présente conservée");

  const [call] = backend.callsOf("profile_import_save") as Array<{ input: Record<string, Array<Record<string, unknown>>> & { profile: Record<string, unknown> } }>;
  expect(call?.input.profile).toMatchObject({ firstName: "Zoé", lastName: "Martin", headline: "Analyste conformité", contacts: { email: "zoe.martin@example.org", city: "Lille" } });
  expect(call?.input.experiences).toEqual([
    expect.objectContaining({ title: "Chargée de conformité réglementaire", organization: "Société fictive Rhô", startDate: "2022-03", endDate: null, isCurrent: true, items: [{ kind: "mission", text: "Suivi des contrôles de conformité." }] }),
  ]);
  expect(call?.input.education).toEqual([expect.objectContaining({ degree: "Master Droit des affaires", institution: "Université fictive de Lille", startDate: "2019", endDate: "2021" })]);
  expect(call?.input.skills).toEqual([]);
  expect(backend.profile).toMatchObject({ firstName: "Zoé", lastName: "Martin", contacts: expect.objectContaining({ email: "deja@example.org" }) });
  expect(backend.experiences).toHaveLength(1);
});

test("import refusé à l'enregistrement : message, revue conservée, profil intact", async ({ page, backend }) => {
  backend.on("cv_import_pick", () => WORD_CV);
  await page.goto("/#/importer");
  await section(page, /Import d'un CV/).getByRole("button", { name: "Importer un CV…" }).click();
  await section(page, /Formations/).getByRole("checkbox", { name: /Importer/ }).uncheck();
  backend.on("profile_import_save", IpcErrorFor({ kind: "validation", field: "importEntry", code: "experiences" }));
  await page.getByRole("button", { name: "Enregistrer dans mon profil" }).click();
  await expect(page.getByRole("alert")).toContainText("une expérience contient une valeur refusée");
  await expect(section(page, /Formations/).getByRole("checkbox", { name: /Importer/ })).not.toBeChecked();
  expect(backend.experiences).toHaveLength(0);
});

test("abandon de la revue : confirmation, rien n'est enregistré", async ({ page, backend }) => {
  backend.on("cv_import_pick", () => WORD_CV);
  await page.goto("/#/importer");
  await section(page, /Import d'un CV/).getByRole("button", { name: "Importer un CV…" }).click();
  await page.getByRole("button", { name: "Abandonner l'import" }).click();
  const dialog = page.getByRole("dialog", { name: "Abandonner l'import ?" });
  await dialog.getByRole("button", { name: "Continuer la revue" }).click();
  await expect(section(page, /Expériences/)).toBeVisible();
  await page.getByRole("button", { name: "Abandonner l'import" }).click();
  await dialog.getByRole("button", { name: "Abandonner l'import" }).click();
  await expect(section(page, /Expériences/)).toHaveCount(0);
  expect(backend.callsOf("profile_import_save")).toHaveLength(0);
});

test("document sans élément de CV reconnu : expliqué, pas de revue", async ({ page, backend }) => {
  backend.on("cv_import_pick", () => ({
    kind: "txt",
    fileName: "notes.txt",
    size: 300,
    encoding: "UTF-8",
    paragraphs: [{ text: "liste de courses : pain, lait", heading: null, listItem: false }],
  }));
  await page.goto("/#/importer");
  await section(page, /Import d'un CV/).getByRole("button", { name: "Importer un CV…" }).click();
  await expect(page.getByText(/Aucun élément de CV n'a été reconnu/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Enregistrer dans mon profil" })).toHaveCount(0);
});

test("import PDF : le texte est extrait par pdf.js puis analysé", async ({ page, backend }) => {
  backend.on("cv_import_pick", () => ({ kind: "pdf", fileName: "cv.pdf", size: 51_336 }));
  backend.on("cv_import_pdf_bytes", () => bytes(fixture("cv-sample.pdf")));
  await page.goto("/#/importer");
  await section(page, /Import d'un CV/).getByRole("button", { name: "Importer un CV…" }).click();
  await expect(page.getByText("cv.pdf — PDF, 50 ko, 2 page(s)")).toBeVisible();
  await expect(section(page, /Identité et coordonnées/).getByLabel("Prénom (facultatif)")).toHaveValue("Camille");
  await expect(section(page, /Expériences/).getByLabel("Organisation (facultatif)").first()).toHaveValue(/Œnologie/);
});

test("import PDF sans texte : avertissement « scanné »", async ({ page, backend }) => {
  backend.on("cv_import_pick", () => ({ kind: "pdf", fileName: "scan.pdf", size: 217 }));
  backend.on("cv_import_pdf_bytes", () => bytes(EMPTY_PAGE_PDF));
  await page.goto("/#/importer");
  const panel = section(page, /Import d'un CV/);
  await panel.getByRole("button", { name: "Importer un CV…" }).click();
  await expect(panel.getByText(/Aucun texte n'a été trouvé : ce document est probablement scanné/)).toBeVisible();
});

test("import PDF endommagé : message clair", async ({ page, backend }) => {
  backend.on("cv_import_pick", () => ({ kind: "pdf", fileName: "casse.pdf", size: 20 }));
  backend.on("cv_import_pdf_bytes", () => bytes(new TextEncoder().encode("%PDF-1.7 tronqué")));
  await page.goto("/#/importer");
  const panel = section(page, /Import d'un CV/);
  await panel.getByRole("button", { name: "Importer un CV…" }).click();
  await expect(panel.getByText("Le fichier est endommagé ou incomplet : il n'a pas pu être lu.")).toBeVisible();
});

for (const [code, text] of [
  ["extension_mismatch", "L'extension du fichier ne correspond pas à son contenu."],
  ["encrypted", "Ce document est protégé par un mot de passe."],
  ["too_large", "Le fichier dépasse 10 Mo."],
  ["archive_too_large", "anormalement volumineux une fois décompressé"],
] as const) {
  test(`refus d'import « ${code} » expliqué`, async ({ page, backend }) => {
    backend.on("cv_import_pick", IpcErrorFor({ kind: "validation", field: "import", code }));
    await page.goto("/#/importer");
    const panel = section(page, /Import d'un CV/);
    await panel.getByRole("button", { name: "Importer un CV…" }).click();
    await expect(panel.getByText(text, { exact: false })).toBeVisible();
  });
}
