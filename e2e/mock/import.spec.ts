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

test("import Word : paragraphes, titres et puces affichés", async ({ page, backend }) => {
  backend.on("cv_import_pick", () => ({
    kind: "docx",
    fileName: "mon-cv.docx",
    size: 11_000,
    paragraphs: [
      { text: "Zoé Martin", heading: 1, listItem: false },
      { text: "Expérience", heading: 2, listItem: false },
      { text: "Analyse de risques", heading: null, listItem: true },
    ],
  }));
  await page.goto("/#/importer");
  const panel = section(page, /Import d'un CV/);
  await panel.getByRole("button", { name: "Importer un CV…" }).click();
  await expect(panel.getByText("mon-cv.docx — Word (.docx), 11 ko")).toBeVisible();
  await expect(panel.getByText(/3 paragraphe\(s\) extrait\(s\).*2 titre\(s\) Word reconnu\(s\)/)).toBeVisible();
  await expect(panel.getByText("Analyse de risques")).toBeVisible();
});

test("import PDF : le texte est extrait par pdf.js", async ({ page, backend }) => {
  backend.on("cv_import_pick", () => ({ kind: "pdf", fileName: "cv.pdf", size: 51_336 }));
  backend.on("cv_import_pdf_bytes", () => bytes(fixture("cv-sample.pdf")));
  await page.goto("/#/importer");
  const panel = section(page, /Import d'un CV/);
  await panel.getByRole("button", { name: "Importer un CV…" }).click();
  await expect(panel.getByText("cv.pdf — PDF, 50 ko, 2 page(s)")).toBeVisible();
  await expect(panel.getByText("Camille Exemple-Lefèvre")).toBeVisible();
  await expect(panel.getByText(/Œnologie/).first()).toBeVisible();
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
