import { useEffect, useRef, useState } from "react";
import { userMessage } from "../../lib/errors";
import { cvRender, NativeUnavailableError, type CvPreview, type CvRenderData, type LayoutIssue } from "../../lib/ipc";
import { Notice } from "../../ui/Notice";

/*
 * Briques de l'aperçu d'un CV : rendu en direct, problèmes de mise en page,
 * pages affichées. L'export est dans ExportPanel.tsx.
 */

const DEBOUNCE_MS = 150;

export type PreviewState =
  | { kind: "idle" }
  | { kind: "ready"; preview: CvPreview; roundTripMs: number }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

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
    case "sparse_page":
      return `La page ${issue.page} n'est remplie qu'à ${Math.round(issue.fill_ratio * 100)} % avant la page suivante : vérifiez les sauts de page.`;
  }
}

/** Rendu en direct : recompilé peu après chaque modification ; les réponses périmées sont ignorées. */
export function useCvPreview(data: CvRenderData | null): PreviewState {
  const [state, setState] = useState<PreviewState>({ kind: "idle" });
  const requestId = useRef(0);
  // La clé suffit à détecter un changement : `data` est recréé à chaque affichage.
  const key = data ? JSON.stringify(data) : null;

  useEffect(() => {
    const id = ++requestId.current;
    if (key === null) return;
    const timer = window.setTimeout(() => {
      const started = performance.now();
      cvRender
        .preview(JSON.parse(key) as CvRenderData)
        .then((preview) => {
          if (id === requestId.current) setState({ kind: "ready", preview, roundTripMs: Math.round(performance.now() - started) });
        })
        .catch((error: unknown) => {
          if (id !== requestId.current) return;
          setState(error instanceof NativeUnavailableError ? { kind: "unavailable" } : { kind: "error", message: userMessage(error) });
        });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [key]);

  return state;
}

/** Problèmes de mise en page détectés et mesures du rendu (annoncés sans voler le focus). */
export function PreviewStatus({ state }: { state: PreviewState }) {
  return (
    <div aria-live="polite" className="flex flex-col gap-2">
      {state.kind === "idle" && <p className="text-ink-muted">Mise en page en cours…</p>}
      {state.kind === "error" && (
        <Notice tone="danger" variant="block">
          {state.message}
        </Notice>
      )}
      {state.kind === "ready" && (
        <>
          {state.preview.issues.length === 0 ? (
            <Notice tone="success">Aucun problème de mise en page détecté.</Notice>
          ) : (
            state.preview.issues.map((issue) => (
              <Notice key={issue.code} tone="warning">
                {issueText(issue)}
              </Notice>
            ))
          )}
          <p className="text-xs text-ink-muted tabular-nums">
            {state.preview.stats.pageCount} page(s) · compilation {state.preview.stats.compileMs} ms · SVG {state.preview.stats.svgMs} ms ·
            aller-retour {state.roundTripMs} ms
          </p>
        </>
      )}
    </div>
  );
}

/** Export PDF et Word du contenu affiché, par la boîte de dialogue native. */
/** Pages de l'aperçu, affichées comme images : aucun script ni lien actif ne peut s'exécuter. */
export function PreviewPages({ state, className = "" }: { state: PreviewState; className?: string }) {
  return (
    <div className={`flex flex-col items-center gap-6 rounded-md bg-sunken p-6 ${className}`} aria-label="Aperçu du CV" role="region">
      {state.kind === "ready" &&
        state.preview.pages.map((svg, i) => (
          <img
            key={i}
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
            alt={`Page ${i + 1} de l'aperçu du CV`}
            className="w-full max-w-[42rem] bg-white shadow-page"
          />
        ))}
    </div>
  );
}
