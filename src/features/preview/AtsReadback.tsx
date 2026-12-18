import { ScanText } from "lucide-react";
import { useState } from "react";
import { checkExtraction, type ExtractionReport, type Fragment } from "../../core/ats/extraction";
import { cvRender, type CvRenderData } from "../../lib/ipc";
import { userMessage } from "../../lib/errors";
import { extractPdfText } from "../../lib/pdf/extract";
import { loadPdfJs } from "../../lib/pdf/browser";
import { Button } from "../../ui/Button";
import { Notice } from "../../ui/Notice";

type State =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "done"; report: ExtractionReport; ms: number }
  | { kind: "error"; message: string };

const yesNo = (v: boolean | null) => (v === null ? "non renseigné" : v ? "oui" : "non");

function FragmentList({ label, items }: { label: string; items: Fragment[] }) {
  if (items.length === 0) return null;
  return (
    <li>
      <span className="font-semibold">{label} :</span> {items.map((f) => `« ${f.text} »`).join(", ")}
    </li>
  );
}

/** Relit le PDF comme un ATS : texte extrait, ordre de lecture, accents, espaces, liens. */
export function AtsReadback({ data }: { data: CvRenderData }) {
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
    <div className="flex flex-col gap-3 border-t border-rule pt-4">
      <div>
        <Button
          onClick={() => void run()}
          loading={state.kind === "running"}
          loadingLabel="Relecture…"
          icon={<ScanText aria-hidden="true" className="size-4" />}
        >
          Relire le PDF comme un ATS
        </Button>
      </div>

      <div aria-live="polite" className="flex flex-col gap-2">
        {state.kind === "error" && (
          <Notice tone="danger" variant="block">
            {state.message}
          </Notice>
        )}
        {state.kind === "done" && (
          <>
            <Notice tone={state.report.ok ? "success" : "danger"} variant="block">
              <p className="font-semibold">
                {state.report.ok
                  ? `Texte lisible : ${state.report.checked} éléments retrouvés dans l'ordre, accents et liens intacts.`
                  : "Des problèmes de lecture ont été détectés."}
              </p>
              {!state.report.ok && (
              <ul className="mt-1 list-disc pl-5">
                <FragmentList label="Absents du texte extrait" items={state.report.missing} />
                <FragmentList label="Lus dans le désordre" items={state.report.outOfOrder} />
                <FragmentList label="Accents altérés" items={state.report.accentsAltered} />
                <FragmentList label="Espaces altérés" items={state.report.spacingAltered} />
                {state.report.linksMissing.length > 0 && (
                  <li>
                    <span className="font-semibold">Liens non cliquables :</span> {state.report.linksMissing.join(", ")}
                  </li>
                )}
              </ul>
              )}
            </Notice>
            <p className="text-xs text-ink-muted">
              {state.report.pageCount} page(s) · relecture en {state.ms} ms · coordonnées lisibles en page 1 : e-mail{" "}
              {yesNo(state.report.contactsOnFirstPage.email)}, téléphone {yesNo(state.report.contactsOnFirstPage.phone)}
            </p>
            <details>
              <summary className="cursor-pointer text-accent">Texte extrait, dans l'ordre de lecture d'un ATS</summary>
              <pre className="mt-2 max-h-80 overflow-auto rounded-md border border-rule bg-surface p-3 font-mono text-xs whitespace-pre-wrap">
                {state.report.extractedText}
              </pre>
            </details>
          </>
        )}
      </div>
    </div>
  );
}
