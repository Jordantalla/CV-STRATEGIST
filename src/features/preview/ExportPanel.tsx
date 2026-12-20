import { FileDown, FileText, FolderOpen, SquareArrowOutUpRight } from "lucide-react";
import { useState } from "react";
import { EXPORT_GONE, userMessage } from "../../lib/errors";
import { CommandError, cvRender, type CvRenderData, type LayoutIssue } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { Notice } from "../../ui/Notice";
import type { Readback } from "./AtsReadback";

type Format = "pdf" | "docx";
type Message = { kind: "saved"; format: Format; fileName: string } | { kind: "cancelled" } | { kind: "error"; text: string };

/**
 * Export PDF et Word, puis contrôle (L10, D-025) : le nom du fichier est
 * proposé, le PDF écrit est aussitôt relu sur le disque comme un ATS (résultat
 * dans le contrôle ATS, L12), et le
 * fichier peut être ouvert ou affiché dans son dossier.
 */
export function ExportPanel({
  data,
  ready,
  issues,
  fileStem,
  readback,
}: {
  data: CvRenderData;
  /** L'aperçu est à jour : l'export correspond à ce qui est affiché. */
  ready: boolean;
  /** Problèmes de mise en page signalés par l'aperçu. */
  issues: LayoutIssue[];
  fileStem: string;
  /** Relecture comme un ATS (contrôle ATS) : relancée sur le fichier écrit après un export PDF. */
  readback: Readback;
}) {
  const [message, setMessage] = useState<Message | null>(null);
  const [exporting, setExporting] = useState<Format | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function onExport(format: Format) {
    if (exporting) return;
    setExporting(format);
    setMessage(null);
    setActionError(null);
    try {
      const result =
        format === "pdf"
          ? await cvRender.exportPdf(data, fileStem)
          : await cvRender.saveDocx(await (await import("../../lib/docx/build")).cvDocxBytes(data), fileStem);
      if (!result.saved) {
        setMessage({ kind: "cancelled" });
        return;
      }
      setMessage({ kind: "saved", format, fileName: result.fileName ?? "" });
      // Contrôle après export : le fichier réellement écrit est relu comme par un ATS.
      if (format === "pdf") void readback.run("exported");
    } catch (error) {
      setMessage({ kind: "error", text: userMessage(error) });
    } finally {
      setExporting(null);
    }
  }

  async function onFileAction(action: () => Promise<null>) {
    setActionError(null);
    try {
      await action();
    } catch (error) {
      setActionError(error instanceof CommandError && error.payload.kind === "not_found" ? EXPORT_GONE : userMessage(error));
    }
  }

  const issueCount = issues.length;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          onClick={() => void onExport("pdf")}
          disabled={exporting !== null || !ready}
          loading={exporting === "pdf"}
          loadingLabel="Export…"
          icon={<FileDown aria-hidden="true" className="size-4" />}
        >
          Exporter en PDF
        </Button>
        <Button
          onClick={() => void onExport("docx")}
          disabled={exporting !== null || !ready}
          loading={exporting === "docx"}
          loadingLabel="Export…"
          icon={<FileText aria-hidden="true" className="size-4" />}
        >
          Exporter en Word (.docx)
        </Button>
      </div>
      <div role="status" className="flex flex-col gap-2 empty:hidden">
        {message?.kind === "cancelled" && <p className="text-sm text-ink-muted">Export annulé : aucun fichier enregistré.</p>}
        {message?.kind === "error" && (
          <Notice tone="danger" variant="block">
            {message.text}
          </Notice>
        )}
        {message?.kind === "saved" && (
          <Notice tone="success" variant="block">
            <span className="flex flex-col items-start gap-2">
              <span>
                {message.format === "pdf" ? "PDF enregistré" : "Document Word enregistré"} : <span className="font-semibold break-all">{message.fileName}</span>
                {issueCount > 0 &&
                  ` — attention, l'aperçu signale ${issueCount === 1 ? "un problème" : `${issueCount} problèmes`} de mise en page, présent${issueCount > 1 ? "s" : ""} aussi dans le fichier.`}
                {message.format === "docx" &&
                  " Word affiche le CV avec ses propres polices (Calibri, Cambria) : la mise en page est proche du PDF, pas identique."}
              </span>
              <span className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" icon={<SquareArrowOutUpRight aria-hidden="true" className="size-4" />} onClick={() => void onFileAction(cvRender.openLast)}>
                  Ouvrir le fichier
                </Button>
                <Button size="sm" variant="secondary" icon={<FolderOpen aria-hidden="true" className="size-4" />} onClick={() => void onFileAction(cvRender.revealLast)}>
                  Afficher dans le dossier
                </Button>
              </span>
            </span>
          </Notice>
        )}
        {actionError && (
          <Notice tone="danger" role="alert">
            {actionError}
          </Notice>
        )}
      </div>
    </>
  );
}
