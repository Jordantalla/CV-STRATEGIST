import type { Page } from "@playwright/test";
import type { MockBackend } from "../support/mockBackend";
import { createCv, fillProfile } from "./cvHelpers";
import { bytes, expect, fixture, IpcErrorFor, section, test } from "./setup";

/** L'aperçu et les exports vivent dans l'éditeur du CV (D-023). */
async function openEditor(page: Page, backend: MockBackend) {
  fillProfile(backend);
  await createCv(page);
  return section(page, "Aperçu");
}

test("l'aperçu affiche les pages rendues et les statistiques", async ({ page, backend }) => {
  const render = await openEditor(page, backend);
  await expect(render.getByRole("img", { name: /page 1/i })).toBeVisible();
  await expect(render.getByText("Aucun problème de mise en page détecté.")).toBeVisible();
  expect(backend.callsOf("cv_preview").length).toBeGreaterThan(0);
});

test("un débordement de pages est signalé", async ({ page, backend }) => {
  backend.on("cv_preview", () => ({
    pages: ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>'],
    issues: [{ code: "overflow", page_count: 2, max_pages: 1 }],
    stats: { pageCount: 2, compileMs: 9, svgMs: 3 },
  }));
  const render = await openEditor(page, backend);
  await expect(render.getByText(/Le CV fait 2 pages pour 1/)).toBeVisible();
});

test("une erreur de rendu est expliquée", async ({ page, backend }) => {
  backend.on("cv_preview", IpcErrorFor({ kind: "render" }));
  const render = await openEditor(page, backend);
  await expect(render.getByText(/La mise en page du CV a échoué/)).toBeVisible();
});

test("modifier la mise en page relance l'aperçu (avec temporisation)", async ({ page, backend }) => {
  const render = await openEditor(page, backend);
  await expect(render.getByRole("img", { name: /page 1/i })).toBeVisible();
  const before = backend.callsOf("cv_preview").length;
  await section(page, "Mise en page").getByLabel("Taille du texte").selectOption({ label: "11 pt" });
  await expect.poll(() => backend.callsOf("cv_preview").length).toBe(before + 1);
  const last = backend.callsOf("cv_preview").at(-1) as { data: { layout: { fontSize: number } } };
  expect(last.data.layout.fontSize).toBe(11);
});

test("export PDF : enregistré puis annulé", async ({ page, backend }) => {
  const render = await openEditor(page, backend);
  await render.getByRole("button", { name: "Exporter en PDF" }).click();
  await expect(render.getByRole("status")).toContainText("PDF enregistré : CV.pdf");
  backend.on("cv_export_pdf", () => ({ saved: false, fileName: null }));
  await render.getByRole("button", { name: "Exporter en PDF" }).click();
  await expect(render.getByRole("status")).toContainText("Export annulé.");
});

test("export Word : un vrai fichier .docx (archive ZIP) est transmis", async ({ page, backend }) => {
  const render = await openEditor(page, backend);
  await render.getByRole("button", { name: "Exporter en Word (.docx)" }).click();
  await expect(render.getByRole("status")).toContainText("Document Word enregistré : CV.docx");
  const [sent] = backend.callsOf("cv_save_docx") as Array<{ __bytesLength: number; __head: number[] }>;
  expect(sent?.__head).toEqual([0x50, 0x4b, 0x03, 0x04]);
  expect(sent?.__bytesLength).toBeGreaterThan(5000);
});

test("relecture ATS : les écarts entre le PDF et les données sont listés", async ({ page, backend }) => {
  // Le PDF de la fixture ne correspond pas au CV affiché : des écarts doivent apparaître.
  backend.on("cv_pdf_bytes", () => bytes(fixture("cv-sample.pdf")));
  const render = await openEditor(page, backend);
  await render.getByRole("button", { name: "Relire le PDF comme un ATS" }).click();
  await expect(render.getByText("Des problèmes de lecture ont été détectés.")).toBeVisible();
  await expect(render.getByText(/Absents du texte extrait/)).toBeVisible();
  await render.getByText("Texte extrait, dans l'ordre de lecture d'un ATS").click();
  await expect(render.getByText(/Camille Exemple-Lefèvre/).first()).toBeVisible();
});
