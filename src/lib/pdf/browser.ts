/**
 * pdf.js pour l'application : chargé à la demande (il pèse plusieurs centaines
 * de ko) et exécuté dans un Web Worker servi par l'application elle-même.
 */
import type { PdfJsLike } from "./extract";

let loaded: Promise<PdfJsLike> | null = null;

export function loadPdfJs(): Promise<PdfJsLike> {
  loaded ??= (async () => {
    const [pdfjs, worker] = await Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs as unknown as PdfJsLike;
  })();
  return loaded;
}
