import { useMemo, type ReactNode } from "react";
import { auditCv } from "../../core/ats/structure";
import type { CvRenderData, CvSaveInput, LayoutIssue } from "../../lib/ipc";
import { readbackKey, useAtsReadback } from "./AtsReadback";
import { AtsReport } from "./AtsReport";
import { ExportPanel } from "./ExportPanel";

/**
 * Export et contrôle ATS d'un CV (L10, L12) : ils partagent la relecture du
 * PDF, que l'export PDF relance sur le fichier écrit et que le contrôle ATS
 * prend en compte tant que le contenu n'a pas changé.
 */
export function useCvChecks(data: CvRenderData, draft: Pick<CvSaveInput, "template" | "sections">, pageCount: number | null) {
  const readback = useAtsReadback(data);
  const key = readbackKey(data);
  const done = readback.state.kind === "done" ? readback.state : null;
  const fresh = done !== null && done.key === key;
  const audit = useMemo(
    () => auditCv({ draft, render: data, pageCount, extraction: fresh ? done.report : null }),
    [draft, data, pageCount, fresh, done],
  );
  return { readback, audit, stale: done !== null && !fresh };
}

export function CvExport({
  data,
  draft,
  ready,
  issues,
  pageCount,
  fileStem,
  editable,
  children,
}: {
  data: CvRenderData;
  draft: Pick<CvSaveInput, "template" | "sections">;
  ready: boolean;
  issues: LayoutIssue[];
  pageCount: number | null;
  fileStem: string;
  editable: boolean;
  /** Affiché entre l'export et le contrôle ATS (les pages de l'aperçu). */
  children?: ReactNode;
}) {
  const { readback, audit, stale } = useCvChecks(data, draft, pageCount);
  return (
    <>
      <ExportPanel data={data} ready={ready} issues={issues} fileStem={fileStem} readback={readback} />
      {children}
      <AtsReport audit={audit} readback={readback} stale={stale} editable={editable} />
    </>
  );
}
