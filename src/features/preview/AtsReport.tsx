import { CircleAlert, Lightbulb, OctagonX } from "lucide-react";
import type { ReactNode } from "react";
import { allFindings } from "../../core/ats/report";
import type { Finding, Severity } from "../../core/ats/structure";
import { SECTION_LABEL } from "../../core/cv/resolve";
import type { AtsReport as Report } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { Notice } from "../../ui/Notice";
import { AtsReadback, type Readback } from "./AtsReadback";
import { KeywordReport, OfferPicker } from "./KeywordReport";
import type { OfferCheck } from "./useOfferCheck";

const GROUPS: { severity: Severity; title: string; icon: ReactNode }[] = [
  { severity: "blocking", title: "Problèmes bloquants", icon: <OctagonX aria-hidden="true" className="size-4 shrink-0 text-danger" /> },
  { severity: "warning", title: "Avertissements", icon: <CircleAlert aria-hidden="true" className="size-4 shrink-0 text-warning" /> },
  { severity: "suggestion", title: "Suggestions", icon: <Lightbulb aria-hidden="true" className="size-4 shrink-0 text-ink-muted" /> },
];

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Où mène « Corriger » : la rubrique concernée, ou le bloc de l'éditeur qui règle le problème. */
export function findingTarget(f: Finding): { id: string; label: string } | null {
  if (f.section) return { id: `rubrique-${f.section}`, label: `Aller à la rubrique ${SECTION_LABEL[f.section]}` };
  if (f.category === "contacts" && f.rule !== "name_missing" && f.rule !== "headline_missing") return { id: "cv-coordonnees-titre", label: "Aller aux coordonnées affichées" };
  if (f.category === "layout") return { id: "cv-modele-titre", label: "Aller à la mise en page" };
  return null;
}

/** Place le focus (et fait défiler) sur un titre de l'éditeur. */
function goTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.scrollIntoView({ block: "start" });
  el.focus({ preventScroll: true });
}

/**
 * Contrôle ATS (L12, L21, D-027, D-037) : trois scores séparés, mots-clés de
 * l'offre, problèmes classés par gravité avec l'action à mener, rubriques détectées, et relecture du PDF
 * comme un ATS. Diagnostic de qualité, jamais une garantie (§7.5).
 */
export function AtsReport({
  report,
  frozen,
  offers,
  readback,
  stale,
  editable,
}: {
  report: Report;
  /** Rapport gardé avec une version : il ne se recalcule pas. */
  frozen: boolean;
  offers: OfferCheck;
  readback: Readback;
  /** Le CV a changé depuis la dernière relecture : son résultat n'est plus compté. */
  stale: boolean;
  /** Les liens « Aller à » ne servent que sur le CV en cours (pas sur une version figée). */
  editable: boolean;
}) {
  const { structure: audit, keywords, writing, offer } = report;
  const findings = allFindings(report);
  const count = (s: Severity) => findings.filter((f) => f.severity === s).length;
  const counts = [
    count("blocking") && plural(count("blocking"), "problème bloquant", "problèmes bloquants"),
    count("warning") && plural(count("warning"), "avertissement", "avertissements"),
    count("suggestion") && plural(count("suggestion"), "suggestion", "suggestions"),
  ].filter(Boolean);

  return (
    <section aria-labelledby="ats-titre" className="flex flex-col gap-3 border-t border-rule pt-4">
      <h3 id="ats-titre" className="text-lg font-semibold text-ink">
        Contrôle ATS
      </h3>
      <p className="text-sm text-ink-muted">
        Diagnostic de qualité et de compatibilité avec les logiciels de recrutement (ATS). Il ne peut pas garantir le passage de tous les ATS et ne
        prédit pas une embauche.
      </p>

      {frozen && <Notice tone="info">Rapport enregistré avec cette version : il ne change plus, même si vous modifiez votre profil ou l'offre.</Notice>}
      {!frozen && !editable && <Notice tone="info">Version enregistrée sans rapport : il est calculé maintenant, avec votre profil actuel.</Notice>}
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="font-semibold">Structure</dt>
        <dd>
          <span className="font-semibold tabular-nums">{audit.score} / 100</span>
          <span className="text-ink-muted"> — coordonnées, rubriques, titres, dates, mise en page{audit.textChecked ? ", texte extrait" : ""}</span>
        </dd>
        <dt className="font-semibold">Mots-clés</dt>
        <dd>
          {keywords ? (
            <>
              <span className="font-semibold tabular-nums">{keywords.score} / 100</span>
              <span className="text-ink-muted"> — termes de l'offre écrits sur le CV</span>
            </>
          ) : (
            <span className="text-ink-muted">{offer ? "Non évalués : aucun terme comparable dans l'offre." : "Non évalués : aucune offre choisie."}</span>
          )}
        </dd>
        <dt className="font-semibold">Rédaction</dt>
        <dd>
          {writing.score === null ? (
            <span className="text-ink-muted">Non évaluée : aucune phrase à relire sur ce CV.</span>
          ) : (
            <>
              <span className="font-semibold tabular-nums">{writing.score} / 100</span>
              <span className="text-ink-muted"> — répétitions, longueurs, ponctuation. L'orthographe et la grammaire ne sont pas vérifiées : relisez-vous.</span>
            </>
          )}
        </dd>
      </dl>

      {!frozen && <OfferPicker check={offers} />}
      {offer && <KeywordReport keywords={keywords} offer={offer} />}

      <p role="status" className="font-semibold">
        {counts.length > 0 ? `${counts.join(", ")}.` : "Aucun problème de structure ni de rédaction détecté."}
      </p>
      {!audit.textChecked && (
        <Notice tone="info">
          {frozen ? "Le texte extrait du PDF n'avait pas été contrôlé à l'enregistrement : " : stale ? "Le CV a changé depuis la dernière relecture : " : "Le texte extrait du PDF n'est pas encore contrôlé : "}
          relisez le PDF comme un ATS pour {frozen ? "le vérifier maintenant" : "compléter le diagnostic"}.
        </Notice>
      )}

      {GROUPS.map(({ severity, title, icon }) => {
        const list = findings.filter((f) => f.severity === severity);
        if (list.length === 0) return null;
        return (
          <div key={severity} className="flex flex-col gap-2">
            <h4 className="flex items-center gap-1.5 text-sm font-semibold">
              {icon}
              {title} ({list.length})
            </h4>
            <ul className="flex flex-col gap-2">
              {list.map((f, i) => {
                const target = editable ? findingTarget(f) : null;
                return (
                  <li key={`${f.rule}-${i}`} className="border-l-2 border-rule pl-3 text-sm">
                    <p>{f.message}</p>
                    <p className="text-ink-muted">{f.action}</p>
                    {target && (
                      <Button size="sm" variant="tertiary" onClick={() => goTo(target.id)} className="mt-1">
                        {target.label}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      <details className="text-sm">
        <summary className="cursor-pointer text-accent">Rubriques détectées ({audit.sections.filter((s) => s.shown).length})</summary>
        <ul className="mt-2 flex flex-col gap-1">
          {audit.sections.map((s) => (
            <li key={s.kind}>
              « {s.title} » — {!s.shown ? "vide, absente du CV" : s.conventional ? "titre usuel, reconnu" : "titre peu usuel"}
            </li>
          ))}
        </ul>
      </details>

      <AtsReadback readback={readback} />
    </section>
  );
}
