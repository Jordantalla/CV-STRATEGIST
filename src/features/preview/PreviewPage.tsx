import { useState } from "react";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { SelectField, TextAreaField } from "../../ui/Field";
import { PageBody, PageHeader, Section } from "../../ui/Layout";
import { AtsReadback } from "./AtsReadback";
import { ExportButtons, PreviewPages, PreviewStatus, useCvPreview } from "./CvPreview";
import { sampleCv } from "./sampleCv";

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
  const data = sampleCv(summary, extra, maxPages);
  const state = useCvPreview(data);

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

                <PreviewStatus state={state} />

                <div className="flex flex-col gap-2 border-t border-rule pt-4">
                  <ExportButtons data={data} ready={state.kind === "ready"} />
                </div>

                <AtsReadback data={data} />
              </div>

              <PreviewPages state={state} />
            </div>
          </div>
        </Section>
      </PageBody>
    </>
  );
}
