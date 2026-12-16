/**
 * Test d'intégration : relit le PDF réellement produit par Typst
 * (tests/fixtures/cv-sample.pdf, données fictives) avec pdf.js.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { checkExtraction, type CvTextSource } from "../../core/ats/extraction";
import { extractPdfText, joinItems, type PdfJsLike } from "./extract";

const fixture = (name: string) => new URL(`../../../tests/fixtures/${name}`, import.meta.url);
const cv = JSON.parse(readFileSync(fixture("cv-sample.json"), "utf8")) as CvTextSource;
const pdfBytes = () => new Uint8Array(readFileSync(fixture("cv-sample.pdf")));

describe("PDF produit par Typst (fixture de 2 pages)", () => {
  it("restitue tout le texte, dans l'ordre, avec accents, espaces et liens", async () => {
    const pages = await extractPdfText(pdfjs as unknown as PdfJsLike, pdfBytes());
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
