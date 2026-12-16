import { useEffect, useRef, useState } from "react";
import { cvRender, NativeUnavailableError, type CvPreview, type LayoutIssue } from "../../lib/ipc";
import { userMessage } from "../../lib/errors";
import { sampleCv } from "./sampleCv";
import { AtsReadbackPoc } from "./AtsReadbackPoc";

const DEBOUNCE_MS = 150;

function issueText(issue: LayoutIssue): string {
  switch (issue.code) {
    case "overflow":
      return `Le CV fait ${issue.page_count} pages pour ${issue.max_pages} visée(s).`;
    case "nearly_empty_last_page":
      return `La dernière page n'est remplie qu'à ${Math.round(issue.fill_ratio * 100)} %.`;
    case "font_too_small":
      return `Police de ${issue.smallest_pt} pt : en dessous de 9 pt, la lecture devient difficile.`;
    case "outside_margins":
      return `Page ${issue.page} : un texte sort des marges (« ${issue.excerpt}… »).`;
  }
}

type State =
  | { kind: "idle" }
  | { kind: "ready"; preview: CvPreview; roundTripMs: number }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

/**
 * Panneau temporaire de la Phase 0 (P0.3) : aperçu Typst en direct et export PDF.
 * L'éditeur définitif est l'objet du lot L8.
 */
export function CvRenderPoc() {
  const [summary, setSummary] = useState(
    "Diplômée en management des systèmes d'information, je recherche un stage en gestion des risques cyber.",
  );
  const [extra, setExtra] = useState(0);
  const [maxPages, setMaxPages] = useState(1);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const id = ++requestId.current;
    const timer = window.setTimeout(() => {
      const started = performance.now();
      cvRender
        .preview(sampleCv(summary, extra, maxPages))
        .then((preview) => {
          // Ignorer les réponses arrivées après une saisie plus récente.
          if (id === requestId.current) {
            setState({ kind: "ready", preview, roundTripMs: Math.round(performance.now() - started) });
          }
        })
        .catch((error: unknown) => {
          if (id !== requestId.current) return;
          setState(error instanceof NativeUnavailableError
            ? { kind: "unavailable" }
            : { kind: "error", message: userMessage(error) });
        });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [summary, extra, maxPages]);

  async function onExport(format: "pdf" | "docx") {
    if (exporting) return;
    setExporting(true);
    setExportMsg(null);
    try {
      const data = sampleCv(summary, extra, maxPages);
      const result =
        format === "pdf"
          ? await cvRender.exportPdf(data)
          : await cvRender.saveDocx(await (await import("../../lib/docx/build")).cvDocxBytes(data));
      const label = format === "pdf" ? "PDF" : "Document Word";
      setExportMsg(result.saved ? `${label} enregistré : ${result.fileName ?? ""}` : "Export annulé.");
    } catch (error) {
      setExportMsg(userMessage(error));
    } finally {
      setExporting(false);
    }
  }

  if (state.kind === "unavailable") {
    return (
      <section className="border-t border-rule pt-4">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">Rendu Typst</h2>
        <p>Non disponible dans le navigateur : lancez l'application de bureau.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="poc-render" className="border-t border-rule pt-4">
      <h2 id="poc-render" className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-muted">
        Rendu Typst — aperçu et export
      </h2>
      <div className="grid grid-cols-[minmax(16rem,1fr)_minmax(0,1.4fr)] gap-6">
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Profil (texte modifiable)
            <textarea
              value={summary}
              onChange={(e) => setSummary(e.currentTarget.value)}
              rows={6}
              maxLength={3000}
              className="rounded border border-rule bg-surface px-2 py-1.5 text-base"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Expériences supplémentaires (test de débordement) : {extra}
            <input type="range" min={0} max={14} value={extra} onChange={(e) => setExtra(Number(e.currentTarget.value))} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Nombre de pages visé
            <select
              value={maxPages}
              onChange={(e) => setMaxPages(Number(e.currentTarget.value))}
              className="rounded border border-rule bg-surface px-2 py-1.5 text-base"
            >
              <option value={1}>1 page</option>
              <option value={2}>2 pages</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onExport("pdf")}
              disabled={exporting || state.kind !== "ready"}
              className="rounded bg-accent px-3 py-1.5 font-semibold text-white disabled:opacity-60"
            >
              {exporting ? "Export…" : "Exporter en PDF"}
            </button>
            <button
              type="button"
              onClick={() => void onExport("docx")}
              disabled={exporting || state.kind !== "ready"}
              className="rounded border border-accent px-3 py-1.5 font-semibold text-accent disabled:opacity-60"
            >
              Exporter en Word (.docx)
            </button>
          </div>
          {exportMsg && <p role="status">{exportMsg}</p>}

          <div aria-live="polite" className="text-sm">
            {state.kind === "idle" && <p>Mise en page en cours…</p>}
            {state.kind === "error" && <p className="text-danger">{state.message}</p>}
            {state.kind === "ready" && (
              <>
                <p className="text-ink-muted">
                  {state.preview.stats.pageCount} page(s) · compilation {state.preview.stats.compileMs} ms ·
                  SVG {state.preview.stats.svgMs} ms · aller-retour {state.roundTripMs} ms
                </p>
                {state.preview.issues.length === 0 ? (
                  <p className="mt-2 font-semibold text-success">Aucun problème de mise en page détecté.</p>
                ) : (
                  <ul className="mt-2 list-disc pl-5">
                    {state.preview.issues.map((issue) => (
                      <li key={issue.code} className="text-danger">
                        <span className="font-semibold">Attention : </span>{issueText(issue)}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
          <AtsReadbackPoc data={sampleCv(summary, extra, maxPages)} />
        </div>

        <div className="flex flex-col gap-4" aria-label="Aperçu du CV">
          {state.kind === "ready" &&
            state.preview.pages.map((svg, i) => (
              // SVG affiché comme image : aucun script ni lien actif ne peut s'exécuter.
              <img
                key={i}
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                alt={`Page ${i + 1} de l'aperçu du CV`}
                className="w-full border border-rule bg-white shadow-sm"
              />
            ))}
        </div>
      </div>
    </section>
  );
}
