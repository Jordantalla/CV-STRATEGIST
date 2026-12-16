/**
 * Extraction du texte d'un PDF avec pdf.js, dans l'ordre du flux du document
 * (celui que lisent la plupart des ATS). Le module pdf.js est injecté pour
 * fonctionner à l'identique dans l'application (navigateur) et dans les tests (Node).
 */
import type { ExtractedPage } from "../../core/ats/extraction";

/** Sous-ensemble de l'API pdf.js utilisé ici. */
export interface PdfJsLike {
  getDocument(params: {
    data: Uint8Array;
    isEvalSupported?: boolean;
    useSystemFonts?: boolean;
    disableFontFace?: boolean;
    stopAtErrors?: boolean;
  }): { promise: Promise<PdfDocumentLike>; destroy(): Promise<void> };
}

interface PdfDocumentLike {
  numPages: number;
  getPage(n: number): Promise<{
    getTextContent(): Promise<{ items: Array<{ str?: string; hasEOL?: boolean; transform?: number[] }> }>;
    getAnnotations(): Promise<Array<{ subtype?: string; url?: string; unsafeUrl?: string }>>;
  }>;
}

/** Écart vertical (en points) au-delà duquel deux fragments sont sur des lignes différentes. */
const LINE_GAP_PT = 2;

/**
 * Assemble les fragments dans l'ordre du flux. Un retour à la ligne est inséré
 * quand pdf.js le signale (hasEOL) OU quand la ligne de base change : sans cela,
 * deux lignes consécutives (un nom et un titre) seraient lues collées.
 */
export function joinItems(items: Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>): string {
  let out = "";
  let lastY: number | null = null;
  for (const item of items) {
    const y = item.transform?.[5];
    const str = item.str ?? "";
    if (str !== "" && y !== undefined && lastY !== null && Math.abs(y - lastY) > LINE_GAP_PT && !out.endsWith("\n")) {
      out += "\n";
    }
    out += str + (item.hasEOL ? "\n" : "");
    if (str !== "" && y !== undefined) lastY = y;
  }
  return out;
}

/** Limite de sécurité : un CV n'a pas de raison de dépasser ce nombre de pages. */
const MAX_PAGES = 20;

export async function extractPdfText(pdfjs: PdfJsLike, bytes: Uint8Array): Promise<ExtractedPage[]> {
  const task = pdfjs.getDocument({
    data: bytes,
    isEvalSupported: false, // aucune évaluation de code issue du PDF
    useSystemFonts: false,
    disableFontFace: true,
    stopAtErrors: true,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > MAX_PAGES) throw new Error(`PDF trop long (${doc.numPages} pages).`);
    const pages: ExtractedPage[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const text = joinItems(content.items);
      const links = (await page.getAnnotations())
        .filter((a) => a.subtype === "Link")
        .map((a) => a.url ?? a.unsafeUrl)
        .filter((u): u is string => typeof u === "string");
      pages.push({ text, links });
    }
    return pages;
  } finally {
    await task.destroy(); // libère le worker et la mémoire, y compris en cas d'erreur
  }
}

/** Cause d'échec de lecture d'un PDF, traduite en code d'import. */
export function pdfErrorCode(error: unknown): "encrypted" | "malformed" {
  const name = (error as { name?: unknown } | null)?.name;
  return name === "PasswordException" ? "encrypted" : "malformed";
}
