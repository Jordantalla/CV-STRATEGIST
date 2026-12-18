import { FileDown, FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cvRender, NativeUnavailableError, type CvPreview, type LayoutIssue } from "../../lib/ipc";
import { userMessage } from "../../lib/errors";
import { Button } from "../../ui/Button";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { SelectField, TextAreaField } from "../../ui/Field";
import { PageBody, PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { AtsReadback } from "./AtsReadback";
import { sampleCv } from "./sampleCv";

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
 * Page « Aperçu et export » : CV d'exemple fictif, aperçu en direct, export
 * PDF et Word, relecture ATS. L'éditeur de CV définitif est l'objet du lot L8.
 */
export function PreviewPage() {
  const [summary, setSummary] = useState(
    "Diplômée en management des systèmes d'information, je recherche un stage en gestion des risques cyber.",
  );
  const [extra, setExtra] = useState(0);
  const [maxPages, setMaxPages] = useState(1);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [exportMsg, setExportMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [exporting, setExporting] = useState<"pdf" | "docx" | null>(null);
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
          setState(error instanceof NativeUnavailableError ? { kind: "unavailable" } : { kind: "error", message: userMessage(error) });
        });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [summary, extra, maxPages]);

  async function onExport(format: "pdf" | "docx") {
    if (exporting) return;
    setExporting(format);
    setExportMsg(null);
    try {
      const data = sampleCv(summary, extra, maxPages);
      const result =
        format === "pdf"
          ? await cvRender.exportPdf(data)
          : await cvRender.saveDocx(await (await import("../../lib/docx/build")).cvDocxBytes(data));
      const label = format === "pdf" ? "PDF" : "Document Word";
      setExportMsg(result.saved ? { text: `${label} enregistré : ${result.fileName ?? ""}`, ok: true } : { text: "Export annulé.", ok: true });
    } catch (error) {
      setExportMsg({ text: userMessage(error), ok: false });
    } finally {
      setExporting(null);
    }
  }

  const header = (
    <PageHeader
      title="Aperçu et export"
      description="Un CV d'exemple fictif pour vérifier le rendu, la détection des problèmes de mise en page et la lecture par un logiciel de recrutement (ATS)."
    />
  );

  if (state.kind === "unavailable") {
    return (
      <>
        {header}
        <PageBody>
          <Section id="rendu" title="Rendu du CV d'exemple">
            <DesktopOnly />
          </Section>
        </PageBody>
      </>
    );
  }

  return (
    <>
      {header}
      <PageBody>
        <Section id="rendu" title="Rendu du CV d'exemple">
          <div className="@container">
            <div className="grid gap-8 @4xl:grid-cols-[minmax(17rem,22rem)_minmax(0,1fr)]">
              <div className="flex flex-col gap-4">
                <TextAreaField
                  label="Profil (texte modifiable)"
                  value={summary}
                  onChange={(e) => setSummary(e.currentTarget.value)}
                  rows={6}
                  maxLength={3000}
                />
                <div className="flex flex-col gap-1">
                  <label htmlFor="extra-experiences" className="text-sm font-semibold">
                    Expériences supplémentaires : {extra}
                  </label>
                  <p id="extra-experiences-aide" className="text-sm text-ink-muted">
                    Ajoute des expériences fictives pour provoquer un débordement.
                  </p>
                  <input
                    id="extra-experiences"
                    type="range"
                    min={0}
                    max={14}
                    value={extra}
                    aria-describedby="extra-experiences-aide"
                    onChange={(e) => setExtra(Number(e.currentTarget.value))}
                    className="accent-accent"
                  />
                </div>
                <SelectField label="Nombre de pages visé" value={maxPages} onChange={(e) => setMaxPages(Number(e.currentTarget.value))}>
                  <option value={1}>1 page</option>
                  <option value={2}>2 pages</option>
                </SelectField>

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
                        {state.preview.stats.pageCount} page(s) · compilation {state.preview.stats.compileMs} ms · SVG{" "}
                        {state.preview.stats.svgMs} ms · aller-retour {state.roundTripMs} ms
                      </p>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 border-t border-rule pt-4">
                  <Button
                    variant="primary"
                    onClick={() => void onExport("pdf")}
                    disabled={exporting !== null || state.kind !== "ready"}
                    loading={exporting === "pdf"}
                    loadingLabel="Export…"
                    icon={<FileDown aria-hidden="true" className="size-4" />}
                  >
                    Exporter en PDF
                  </Button>
                  <Button
                    onClick={() => void onExport("docx")}
                    disabled={exporting !== null || state.kind !== "ready"}
                    loading={exporting === "docx"}
                    loadingLabel="Export…"
                    icon={<FileText aria-hidden="true" className="size-4" />}
                  >
                    Exporter en Word (.docx)
                  </Button>
                </div>
                {exportMsg && (
                  <Notice tone={exportMsg.ok ? "success" : "danger"} role="status">
                    {exportMsg.text}
                  </Notice>
                )}

                <AtsReadback data={sampleCv(summary, extra, maxPages)} />
              </div>

              <div className="flex flex-col items-center gap-6 rounded-md bg-sunken p-6" aria-label="Aperçu du CV" role="region">
                {state.kind === "ready" &&
                  state.preview.pages.map((svg, i) => (
                    // SVG affiché comme image : aucun script ni lien actif ne peut s'exécuter.
                    <img
                      key={i}
                      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                      alt={`Page ${i + 1} de l'aperçu du CV`}
                      className="w-full max-w-[42rem] bg-white shadow-page"
                    />
                  ))}
              </div>
            </div>
          </div>
        </Section>
      </PageBody>
    </>
  );
}
