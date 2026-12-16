import { useState } from "react";
import { checkExtraction, type ExtractionReport, type Fragment } from "../../core/ats/extraction";
import { cvRender, type CvRenderData } from "../../lib/ipc";
import { userMessage } from "../../lib/errors";
import { extractPdfText } from "../../lib/pdf/extract";
import { loadPdfJs } from "../../lib/pdf/browser";

type State =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "done"; report: ExtractionReport; ms: number }
  | { kind: "error"; message: string };

const yesNo = (v: boolean | null) => (v === null ? "non renseigné" : v ? "oui" : "non");

function FragmentList({ label, items }: { label: string; items: Fragment[] }) {
  if (items.length === 0) return null;
  return (
    <li className="text-danger">
      <span className="font-semibold">{label} :</span> {items.map((f) => `« ${f.text} »`).join(", ")}
    </li>
  );
}

/**
 * Panneau temporaire de la Phase 0 (P0.4) : relit le PDF comme un ATS
 * (texte extrait, ordre de lecture, accents, espaces, liens).
 */
export function AtsReadbackPoc({ data }: { data: CvRenderData }) {
  const [state, setState] = useState<State>({ kind: "idle" });

  async function run() {
    if (state.kind === "running") return;
    setState({ kind: "running" });
    const started = performance.now();
    try {
      const [bytes, pdfjs] = await Promise.all([cvRender.pdfBytes(data), loadPdfJs()]);
      const pages = await extractPdfText(pdfjs, bytes);
      setState({ kind: "done", report: checkExtraction(data, pages), ms: Math.round(performance.now() - started) });
    } catch (error) {
      console.error("Relecture du PDF échouée", error);
      setState({ kind: "error", message: userMessage(error) });
    }
  }

  return (
    <div className="mt-4 border-t border-rule pt-3">
      <button
        type="button"
        onClick={() => void run()}
        disabled={state.kind === "running"}
        className="rounded border border-accent px-3 py-1.5 font-semibold text-accent disabled:opacity-60"
      >
        {state.kind === "running" ? "Relecture…" : "Relire le PDF comme un ATS"}
      </button>

      <div aria-live="polite" className="mt-3 text-sm">
        {state.kind === "error" && <p className="text-danger">{state.message}</p>}
        {state.kind === "done" && (
          <>
            <p className={state.report.ok ? "font-semibold text-success" : "font-semibold text-danger"}>
              {state.report.ok
                ? `Texte lisible : ${state.report.checked} éléments retrouvés dans l'ordre, accents et liens intacts.`
                : "Des problèmes de lecture ont été détectés."}
            </p>
            <p className="text-ink-muted">
              {state.report.pageCount} page(s) · relecture en {state.ms} ms · coordonnées lisibles en page 1 :
              e-mail {yesNo(state.report.contactsOnFirstPage.email)}, téléphone{" "}
              {yesNo(state.report.contactsOnFirstPage.phone)}
            </p>
            <ul className="mt-1 list-disc pl-5">
              <FragmentList label="Absents du texte extrait" items={state.report.missing} />
              <FragmentList label="Lus dans le désordre" items={state.report.outOfOrder} />
              <FragmentList label="Accents altérés" items={state.report.accentsAltered} />
              <FragmentList label="Espaces altérés" items={state.report.spacingAltered} />
              {state.report.linksMissing.length > 0 && (
                <li className="text-danger">
                  <span className="font-semibold">Liens non cliquables :</span> {state.report.linksMissing.join(", ")}
                </li>
              )}
            </ul>
            <details className="mt-2">
              <summary className="cursor-pointer">Texte extrait, dans l'ordre de lecture d'un ATS</summary>
              <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded border border-rule bg-surface p-2 text-xs">
                {state.report.extractedText}
              </pre>
            </details>
          </>
        )}
      </div>
    </div>
  );
}
