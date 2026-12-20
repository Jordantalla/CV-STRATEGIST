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

const STEM = "Camille Exemple - CV Analyste GRC — Stage";

test("export PDF : nom proposé, contrôle du fichier écrit, ouvrir, afficher, puis annulé", async ({ page, backend }) => {
  backend.on("cv_pdf_bytes", () => bytes(fixture("cv-sample.pdf")));
  const render = await openEditor(page, backend);
  await render.getByRole("button", { name: "Exporter en PDF" }).click();
  await expect(render.getByRole("status").first()).toContainText(`PDF enregistré : ${STEM}.pdf`);
  expect((backend.callsOf("cv_export_pdf").at(-1) as { fileName: string }).fileName).toBe(STEM);
  // Contrôle après export : le fichier écrit est relu (ici la fixture, qui diffère du CV).
  await expect(render.getByText(/Fichier exporté relu\. Des problèmes de lecture/)).toBeVisible();
  expect(backend.callsOf("export_last_pdf_bytes")).toHaveLength(1);
  expect(backend.callsOf("cv_pdf_bytes")).toHaveLength(0);

  await render.getByRole("button", { name: "Ouvrir le fichier" }).click();
  await render.getByRole("button", { name: "Afficher dans le dossier" }).click();
  await expect.poll(() => backend.callsOf("export_reveal_last").length).toBe(1);
  expect(backend.callsOf("export_open_last")).toHaveLength(1);
  // Fichier déplacé depuis : message clair.
  backend.on("export_open_last", IpcErrorFor({ kind: "not_found" }));
  await render.getByRole("button", { name: "Ouvrir le fichier" }).click();
  await expect(render.getByRole("alert")).toContainText("déplacé, renommé ou supprimé depuis");

  backend.on("cv_export_pdf", () => ({ saved: false, fileName: null }));
  await render.getByRole("button", { name: "Exporter en PDF" }).click();
  await expect(render.getByText("Export annulé : aucun fichier enregistré.")).toBeVisible();
  await expect(render.getByRole("button", { name: "Ouvrir le fichier" })).toHaveCount(0);
});

test("export PDF : fichier verrouillé et problèmes de mise en page signalés", async ({ page, backend }) => {
  backend.on("cv_preview", () => ({
    pages: ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>'],
    issues: [{ code: "overflow", page_count: 2, max_pages: 1 }],
    stats: { pageCount: 2, compileMs: 9, svgMs: 3 },
  }));
  backend.on("cv_pdf_bytes", () => bytes(fixture("cv-sample.pdf")));
  const render = await openEditor(page, backend);
  backend.on("cv_export_pdf", IpcErrorFor({ kind: "validation", field: "export", code: "locked" }));
  await render.getByRole("button", { name: "Exporter en PDF" }).click();
  await expect(render.getByText(/il est peut-être ouvert dans un autre programme/)).toBeVisible();
  expect(backend.callsOf("export_last_pdf_bytes")).toHaveLength(0);

  backend.on("cv_export_pdf", () => ({ saved: true, fileName: "CV.pdf" }));
  await render.getByRole("button", { name: "Exporter en PDF" }).click();
  await expect(render.getByText(/attention, l'aperçu signale un problème de mise en page, présent aussi dans le fichier/)).toBeVisible();
});

test("export Word : un vrai fichier .docx (archive ZIP), sous le nom proposé", async ({ page, backend }) => {
  const render = await openEditor(page, backend);
  await render.getByRole("button", { name: "Exporter en Word (.docx)" }).click();
  await expect(render.getByRole("status").first()).toContainText(`Document Word enregistré : ${STEM}.docx`);
  await expect(render.getByText(/Word affiche le CV avec ses propres polices/)).toBeVisible();
  const [sent] = backend.callsOf("cv_save_docx") as Array<{ __bytesLength: number; __head: number[]; __headers: Record<string, string> }>;
  expect(sent?.__head).toEqual([0x50, 0x4b, 0x03, 0x04]);
  expect(sent?.__bytesLength).toBeGreaterThan(5000);
  // Nom transmis encodé (en-tête ASCII), décodé par Rust.
  expect(sent?.__headers["x-file-name"]).toBe(encodeURIComponent(STEM));
  // Pas de relecture PDF après un export Word.
  expect(backend.callsOf("export_last_pdf_bytes")).toHaveLength(0);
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
