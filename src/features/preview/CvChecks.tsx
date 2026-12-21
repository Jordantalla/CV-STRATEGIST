import { useDeferredValue, useEffect, useMemo, type ReactNode } from "react";
import { buildReport } from "../../core/ats/report";
import { thisMonth } from "../../core/import/dates";
import type { ProfileData } from "../../core/profile/gaps";
import type { AtsReport as Report, CvRenderData, CvSaveInput, LayoutIssue, OfferReview } from "../../lib/ipc";
import { readbackKey, useAtsReadback } from "./AtsReadback";
import { AtsReport } from "./AtsReport";
import { ExportPanel } from "./ExportPanel";
import type { OfferCheck } from "./useOfferCheck";

/**
 * Export et contrôle ATS d'un CV (L10, L12) : ils partagent la relecture du
 * PDF, que l'export PDF relance sur le fichier écrit et que le contrôle ATS
 * prend en compte tant que le contenu n'a pas changé.
 */
export function useCvChecks(latest: CvRenderData, latestDraft: Pick<CvSaveInput, "template" | "sections">, pageCount: number | null, profile: ProfileData, review: OfferReview | null) {
  const readback = useAtsReadback(latest);
  // Le contrôle passe après la saisie : sur un CV fourni comparé à une offre, il prend des dizaines de millisecondes.
  const data = useDeferredValue(latest);
  const draft = useDeferredValue(latestDraft);
  const key = readbackKey(data);
  const done = readback.state.kind === "done" ? readback.state : null;
  const fresh = done !== null && done.key === key;
  const report = useMemo(
    () => buildReport({ draft, render: data, pageCount, extraction: fresh ? done.report : null, profile, review, now: thisMonth() }),
    [draft, data, pageCount, fresh, done, profile, review],
  );
  return { readback, report, checked: data, stale: done !== null && !fresh };
}

export function CvExport({
  data,
  draft,
  ready,
  issues,
  pageCount,
  fileStem,
  editable,
  profile,
  offers,
  frozen,
  onReport,
  children,
}: {
  data: CvRenderData;
  draft: Pick<CvSaveInput, "template" | "sections">;
  ready: boolean;
  issues: LayoutIssue[];
  pageCount: number | null;
  fileStem: string;
  editable: boolean;
  profile: ProfileData;
  offers: OfferCheck;
  /** Rapport gardé avec la version affichée ; `null` : calculé maintenant. */
  frozen: Report | null;
  /** Rapport du contenu affiché, pour l'enregistrer avec une version. */
  onReport: (data: CvRenderData, report: Report) => void;
  /** Affiché entre l'export et le contrôle ATS (les pages de l'aperçu). */
  children?: ReactNode;
}) {
  const { readback, report, checked, stale } = useCvChecks(data, draft, pageCount, profile, offers.review);
  useEffect(() => onReport(checked, report), [onReport, checked, report]);
  return (
    <>
      <ExportPanel data={data} ready={ready} issues={issues} fileStem={fileStem} readback={readback} />
      {children}
      <AtsReport report={frozen ?? report} frozen={frozen !== null} offers={offers} readback={readback} stale={stale} editable={editable} />
    </>
  );
}
