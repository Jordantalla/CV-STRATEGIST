/**
 * Test d'intégration : relit le PDF réellement produit par Typst
 * (tests/fixtures/cv-sample.pdf, données fictives) avec pdf.js.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { checkExtraction, type CvTextSource } from "../../core/ats/extraction";
import { extractPdfText, joinItems, layoutLines, pdfErrorCode, type PdfJsLike, type PdfTextItem } from "./extract";

const fixture = (name: string) => new URL(`../../../tests/fixtures/${name}`, import.meta.url);
const cv = JSON.parse(readFileSync(fixture("cv-sample.json"), "utf8")) as CvTextSource;
const pdfBytes = (name = "cv-sample.pdf") => new Uint8Array(readFileSync(fixture(name)));

/** Un PDF par modèle, produit par Typst (`regenere_fixture_pdf`) : §6 et §17.2 de la spécification. */
const PDF_BY_TEMPLATE = [
  ["ATS minimaliste", "cv-sample.pdf"],
  ["Professionnel moderne (titres en marge)", "cv-sample-modern.pdf"],
  ["Étudiant / Junior", "cv-sample-junior.pdf"],
] as const;

describe.each(PDF_BY_TEMPLATE)("PDF produit par Typst, modèle %s (fixture de 2 pages)", (_label, file) => {
  it("restitue tout le texte, dans l'ordre, avec accents, espaces et liens", async () => {
    const pages = await extractPdfText(pdfjs as unknown as PdfJsLike, pdfBytes(file));
    const report = checkExtraction(cv, pages);
    expect(report.pageCount).toBe(2);
    expect({
      missing: report.missing,
      outOfOrder: report.outOfOrder,
      accents: report.accentsAltered,
      spacing: report.spacingAltered,
      links: report.linksMissing,
    }).toEqual({ missing: [], outOfOrder: [], accents: [], spacing: [], links: [] });
    expect(report.contactsOnFirstPage).toEqual({ email: true, phone: true });
    expect(report.checked).toBeGreaterThan(60);
    expect(report.extractedText).toContain("Œnologie");
  });

  it("lecture pour l'import (colonnes) : une seule colonne détectée, même ordre", async () => {
    const pages = await extractPdfText(pdfjs as unknown as PdfJsLike, pdfBytes(file), { layout: true });
    const report = checkExtraction(cv, pages);
    expect({ missing: report.missing, outOfOrder: report.outOfOrder, accents: report.accentsAltered }).toEqual({ missing: [], outOfOrder: [], accents: [] });
  });
});

describe("PDF produit par Typst", () => {
  it("refuse un fichier qui n'est pas un PDF", async () => {
    const notPdf = new TextEncoder().encode("ceci n'est pas un PDF");
    await expect(extractPdfText(pdfjs as unknown as PdfJsLike, notPdf)).rejects.toThrow();
  });
});

describe("joinItems", () => {
  it("sépare deux lignes même sans indicateur de fin de ligne", () => {
    const items = [
      { str: "Camille Exemple", hasEOL: false, transform: [1, 0, 0, 1, 51, 772] },
      { str: "Analyste GRC junior", hasEOL: false, transform: [1, 0, 0, 1, 51, 759] },
      { str: " ", hasEOL: false, transform: [1, 0, 0, 1, 150, 759] },
      { str: "suite", hasEOL: true, transform: [1, 0, 0, 1, 160, 759] },
    ];
    expect(joinItems(items)).toBe("Camille Exemple\nAnalyste GRC junior suite\n");
  });
});

/** PDF minimal d'une page sans aucun texte (comme une page scannée, image en moins). */
const EMPTY_PAGE_PDF = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >> endobj
trailer << /Root 1 0 R >>
%%EOF`;

describe("PDF importé", () => {
  it("une page sans texte est lue sans erreur et ne donne aucun texte", async () => {
    const { assessText } = await import("../../core/import/assess");
    const pages = await extractPdfText(pdfjs as unknown as PdfJsLike, new TextEncoder().encode(EMPTY_PAGE_PDF));
    expect(pages).toHaveLength(1);
    expect(assessText(pages.map((p) => p.text), pages.length)).toEqual(["no_text"]);
  });

  it("classe les échecs de lecture : mot de passe ou fichier endommagé", async () => {
    expect(pdfErrorCode({ name: "PasswordException" })).toBe("encrypted");
    const error = await extractPdfText(pdfjs as unknown as PdfJsLike, new TextEncoder().encode("%PDF-1.7 tronqué")).catch(
      (e: unknown) => e,
    );
    expect(pdfErrorCode(error)).toBe("malformed");
  });
});

describe("layoutLines (ordre de lecture pour l'import)", () => {
  const at = (str: string, x: number, y: number, width = str.length * 5): PdfTextItem => ({ str, transform: [1, 0, 0, 1, x, y], width });

  it("lit une colonne latérale puis la colonne principale, en-tête pleine largeur d'abord", () => {
    const items = [
      at("Sofia Test — Comptable — en-tête fictif pleine largeur", 40, 800, 400),
      ...["CONTACT", "sofia.test@example.org", "Marseille", "LANGUES", "Italien : natif"].map((t, i) => at(t, 40, 760 - i * 14, 120)),
      ...["EXPÉRIENCE", "Comptable — Cabinet fictif", "2019 - 2025", "Tenue de la comptabilité", "FORMATION", "BTS Comptabilité"].map((t, i) => at(t, 220, 760 - i * 14 - 5, 200)),
    ];
    // Ordre du flux mélangé (comme le produisent certains outils) : le résultat ne doit pas en dépendre.
    const lines = layoutLines([...items].reverse());
    expect(lines).toEqual([
      "Sofia Test — Comptable — en-tête fictif pleine largeur",
      "CONTACT", "sofia.test@example.org", "Marseille", "LANGUES", "Italien : natif",
      "EXPÉRIENCE", "Comptable — Cabinet fictif", "2019 - 2025", "Tenue de la comptabilité", "FORMATION", "BTS Comptabilité",
    ]);
  });

  it("une colonne avec dates alignées à droite n'est pas coupée", () => {
    const items = [0, 1, 2, 3, 4].flatMap((i) => [at(`Intitulé fictif ${i}`, 40, 700 - i * 20, 150), at(`202${i} – 202${i + 1}`, 400, 700 - i * 20, 80)]);
    expect(layoutLines(items)).toHaveLength(5);
    // Chaque intitulé reste sur la ligne de sa période.
    expect(layoutLines(items).every((l, i) => l.startsWith(`Intitulé fictif ${i}`) && l.endsWith(`202${i} – 202${i + 1}`))).toBe(true);
  });
});
