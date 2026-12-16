import { useState } from "react";
import { assessText, paragraphsFromLines, type ImportedParagraph, type ImportWarning } from "../../core/import/assess";
import { importMessage, userMessage } from "../../lib/errors";
import { cvImport } from "../../lib/ipc";
import { loadPdfJs } from "../../lib/pdf/browser";
import { extractPdfText, pdfErrorCode } from "../../lib/pdf/extract";

interface Result {
  fileName: string;
  format: string;
  size: number;
  pages: number | null;
  paragraphs: ImportedParagraph[];
  warnings: ImportWarning[];
  ms: number;
}

type State =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "cancelled" }
  | { kind: "done"; result: Result }
  | { kind: "error"; message: string };

const WARNINGS: Record<ImportWarning, string> = {
  no_text:
    "Aucun texte n'a été trouvé : ce document est probablement scanné ou composé d'images. La reconnaissance de texte (OCR) n'est pas encore disponible ; importez plutôt la version Word ou un PDF exporté depuis votre traitement de texte.",
  little_text: "Très peu de texte a été trouvé : une partie du CV est peut-être en image et ne pourra pas être analysée.",
};

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} ko` : `${(bytes / 1024 / 1024).toFixed(1)} Mo`;

/**
 * Panneau temporaire de la Phase 0 (P0.6) : import d'un CV existant et
 * restitution du texte extrait. L'analyse en rubriques et l'écran de
 * validation viendront au lot L11 ; rien n'est enregistré ici.
 */
export function ImportPoc() {
  const [state, setState] = useState<State>({ kind: "idle" });

  async function run() {
    if (state.kind === "running") return;
    setState({ kind: "running" });
    const started = performance.now();
    try {
      const picked = await cvImport.pick();
      if (picked.kind === "cancelled") {
        setState({ kind: "cancelled" });
        return;
      }
      let paragraphs: ImportedParagraph[];
      let pages: number | null = null;
      let format: string;
      if (picked.kind === "pdf") {
        const [bytes, pdfjs] = await Promise.all([cvImport.pdfBytes(), loadPdfJs()]);
        let extracted;
        try {
          extracted = await extractPdfText(pdfjs, bytes);
        } catch (error) {
          console.error("Lecture du PDF importé échouée", error);
          setState({ kind: "error", message: importMessage(pdfErrorCode(error)) });
          return;
        }
        pages = extracted.length;
        paragraphs = extracted.flatMap((p) => paragraphsFromLines(p.text));
        format = "PDF";
      } else {
        paragraphs = picked.paragraphs;
        format = picked.kind === "docx" ? "Word (.docx)" : `Texte (${picked.encoding})`;
      }
      const warnings = assessText(paragraphs.map((p) => p.text), pages ?? 1);
      setState({
        kind: "done",
        result: {
          fileName: picked.fileName,
          format,
          size: picked.size,
          pages,
          paragraphs,
          warnings,
          ms: Math.round(performance.now() - started),
        },
      });
    } catch (error) {
      setState({ kind: "error", message: userMessage(error) });
    }
  }

  return (
    <section aria-labelledby="import-title" className="mt-10 border-t border-rule pt-6">
      <h2 id="import-title" className="text-lg font-semibold">
        Import d'un CV existant (P0.6)
      </h2>
      <p className="mt-1 text-sm text-ink-muted">
        PDF, Word (.docx) ou texte (.txt), 10 Mo au plus. Le fichier est lu sur cet ordinateur uniquement ; rien n'est
        enregistré à cette étape.
      </p>
      <button
        type="button"
        onClick={() => void run()}
        disabled={state.kind === "running"}
        className="mt-3 rounded bg-accent px-3 py-1.5 font-semibold text-white disabled:opacity-60"
      >
        {state.kind === "running" ? "Lecture…" : "Importer un CV…"}
      </button>

      <div aria-live="polite" className="mt-3 text-sm">
        {state.kind === "cancelled" && <p>Import annulé.</p>}
        {state.kind === "error" && <p className="text-danger">{state.message}</p>}
        {state.kind === "done" && (
          <>
            <p className="font-semibold">
              {state.result.fileName} — {state.result.format}, {formatSize(state.result.size)}
              {state.result.pages !== null && `, ${state.result.pages} page(s)`}
            </p>
            <p className="text-ink-muted">
              {state.result.paragraphs.length} paragraphe(s) extrait(s) en {state.result.ms} ms
              {state.result.paragraphs.some((p) => p.heading !== null) &&
                ` · ${state.result.paragraphs.filter((p) => p.heading !== null).length} titre(s) Word reconnu(s)`}
            </p>
            {state.result.warnings.map((w) => (
              <p key={w} className="mt-1 text-danger">
                {WARNINGS[w]}
              </p>
            ))}
            {state.result.paragraphs.length > 0 && (
              <div className="mt-2 max-h-96 overflow-auto rounded border border-rule bg-surface p-3">
                {state.result.paragraphs.map((p, i) =>
                  p.heading !== null ? (
                    <p key={i} className="mt-2 font-semibold first:mt-0">
                      {p.text}
                    </p>
                  ) : (
                    <p key={i} className={`whitespace-pre-wrap ${p.listItem ? "pl-4 before:content-['•_']" : ""}`}>
                      {p.text}
                    </p>
                  ),
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
