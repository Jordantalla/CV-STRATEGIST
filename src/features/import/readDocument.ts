import { paragraphsFromLines, type ImportedParagraph } from "../../core/import/assess";
import { importMessage } from "../../lib/errors";
import { cvImport, type ImportPick } from "../../lib/ipc";
import { loadPdfJs } from "../../lib/pdf/browser";
import { extractPdfText, pdfErrorCode } from "../../lib/pdf/extract";

export type ReadDocument =
  | { ok: true; paragraphs: ImportedParagraph[]; pages: number | null; format: string }
  | { ok: false; message: string };

/**
 * Texte d'un fichier choisi et validé par le processus natif (import d'un CV
 * ou d'une offre). Word et texte arrivent déjà lus ; le PDF est lu ici.
 */
export async function readDocument(picked: Exclude<ImportPick, { kind: "cancelled" }>): Promise<ReadDocument> {
  if (picked.kind !== "pdf") {
    const format = picked.kind === "docx" ? "Word (.docx)" : `Texte (${picked.encoding})`;
    return { ok: true, paragraphs: picked.paragraphs, pages: null, format };
  }
  const [bytes, pdfjs] = await Promise.all([cvImport.pdfBytes(), loadPdfJs()]);
  try {
    // Ordre de lecture tenant compte des colonnes (colonne latérale).
    const extracted = await extractPdfText(pdfjs, bytes, { layout: true });
    return { ok: true, paragraphs: extracted.flatMap((p) => paragraphsFromLines(p.text)), pages: extracted.length, format: "PDF" };
  } catch (error) {
    console.error("Lecture du PDF importé échouée", error);
    return { ok: false, message: importMessage(pdfErrorCode(error)) };
  }
}
