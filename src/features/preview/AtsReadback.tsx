import { ScanText } from "lucide-react";
import { useRef, useState } from "react";
import { checkExtraction, type ExtractionReport, type Fragment } from "../../core/ats/extraction";
import { CommandError, cvRender, type CvRenderData } from "../../lib/ipc";
import { EXPORT_GONE, userMessage } from "../../lib/errors";
import { extractPdfText } from "../../lib/pdf/extract";
import { loadPdfJs } from "../../lib/pdf/browser";
import { Button } from "../../ui/Button";
import { Notice } from "../../ui/Notice";

/** « preview » : PDF rendu depuis l'aperçu ; « exported » : fichier exporté, relu sur le disque. */
export type ReadbackSource = "preview" | "exported";

type State =
  | { kind: "idle" }
  | { kind: "running"; source: ReadbackSource }
  /** `key` : contenu relu (pour savoir si le CV a changé depuis). */
  | { kind: "done"; source: ReadbackSource; report: ExtractionReport; ms: number; key: string }
  | { kind: "error"; source: ReadbackSource; message: string };

export interface Readback {
  state: State;
  run: (source: ReadbackSource) => Promise<void>;
}

/** Clé du contenu relu : une relecture ne vaut que pour ce contenu-là. */
export const readbackKey = (data: CvRenderData) => JSON.stringify(data);

/** Relecture comme un ATS du PDF de l'aperçu, ou du dernier fichier exporté (contrôle après export). */
export function useAtsReadback(data: CvRenderData): Readback {
  const [state, setState] = useState<State>({ kind: "idle" });
  const running = useRef(false);

  async function run(source: ReadbackSource) {
    if (running.current) return;
    running.current = true;
    setState({ kind: "running", source });
    const started = performance.now();
    try {
      const [bytes, pdfjs] = await Promise.all([source === "exported" ? cvRender.lastPdfBytes() : cvRender.pdfBytes(data), loadPdfJs()]);
      const pages = await extractPdfText(pdfjs, bytes);
      setState({ kind: "done", source, report: checkExtraction(data, pages), ms: Math.round(performance.now() - started), key: readbackKey(data) });
    } catch (error) {
      console.error("Relecture du PDF échouée", error);
      const gone = source === "exported" && error instanceof CommandError && error.payload.kind === "not_found";
      setState({ kind: "error", source, message: gone ? EXPORT_GONE : userMessage(error) });
    } finally {
      running.current = false;
    }
  }

  return { state, run };
}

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
export function AtsReadback({ readback }: { readback: Readback }) {
  const { state, run } = readback;
  const exported = state.kind !== "idle" && state.source === "exported";

  return (
    <div className="flex flex-col gap-3 border-t border-rule pt-4">
      <div>
        <Button
          onClick={() => void run("preview")}
          loading={state.kind === "running"}
          loadingLabel="Relecture…"
          // Sur une fenêtre étroite ou très agrandie, le libellé passe à la ligne au lieu de déborder.
          className="h-auto! min-h-9 max-w-full whitespace-normal! py-1"
          icon={<ScanText aria-hidden="true" className="size-4" />}
        >
          Relire le PDF comme un ATS
        </Button>
      </div>

      <div aria-live="polite" className="flex flex-col gap-2">
        {state.kind === "running" && exported && <p className="text-sm text-ink-muted">Contrôle du fichier exporté…</p>}
        {state.kind === "error" && (
          <Notice tone="danger" variant="block">
            {exported ? "Le fichier exporté n'a pas pu être relu : " : ""}
            {state.message}
          </Notice>
        )}
        {state.kind === "done" && (
          <>
            <Notice tone={state.report.ok ? "success" : "danger"} variant="block">
              <p className="font-semibold">
                {exported && "Fichier exporté relu. "}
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
