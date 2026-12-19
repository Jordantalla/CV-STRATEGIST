import { useId } from "react";
import {
  ACCENTS,
  BODY_FONT_LABEL,
  FONT_SIZES,
  formatPt,
  MARGIN_LABEL,
  MARGINS_MM,
  SPACING_LABEL,
} from "../../core/cv/layout";
import { BODY_FONTS, SPACINGS, type CvLayout } from "../../lib/ipc";
import { RadioGroup, SelectField } from "../../ui/Field";

/** Réglages de mise en page d'un CV : uniquement les valeurs acceptées par Rust (D-023). */
export function LayoutSettings({ layout, onChange }: { layout: CvLayout; onChange: (patch: Partial<CvLayout>) => void }) {
  const accentId = useId();
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <SelectField
          label="Taille du texte"
          hint="10 à 11 pt se lisent bien à l'écran et imprimés."
          value={String(layout.fontSize)}
          onChange={(e) => onChange({ fontSize: Number(e.currentTarget.value) })}
        >
          {FONT_SIZES.map((s) => (
            <option key={s} value={String(s)}>
              {formatPt(s)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Marges"
          value={String(layout.marginMm)}
          onChange={(e) => onChange({ marginMm: Number(e.currentTarget.value) })}
        >
          {MARGINS_MM.map((m) => (
            <option key={m} value={String(m)}>
              {MARGIN_LABEL[m]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Police du texte"
          hint="Source Sans 3 ou Libertinus Serif, incluses dans l'application."
          value={layout.bodyFont}
          onChange={(e) => onChange({ bodyFont: e.currentTarget.value as CvLayout["bodyFont"] })}
        >
          {BODY_FONTS.map((f) => (
            <option key={f} value={f}>
              {BODY_FONT_LABEL[f]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Nombre de pages visé"
          hint="Au-delà, l'aperçu le signale."
          value={String(layout.maxPages)}
          onChange={(e) => onChange({ maxPages: Number(e.currentTarget.value) })}
        >
          <option value="1">1 page</option>
          <option value="2">2 pages</option>
        </SelectField>
      </div>

      <RadioGroup
        legend="Espacement"
        name="espacement"
        options={SPACINGS.map((s) => ({ value: s, label: SPACING_LABEL[s] }))}
        value={layout.spacing}
        onChange={(spacing) => onChange({ spacing })}
      />

      <fieldset aria-describedby={`${accentId}-aide`} className="flex flex-col gap-2">
        <legend className="text-sm font-semibold text-ink">Couleur d'accent</legend>
        <p id={`${accentId}-aide`} className="text-sm text-ink-muted">
          Titres de rubriques et filets. Toutes ces couleurs restent lisibles une fois imprimées.
        </p>
        <div className="flex flex-wrap gap-2">
          {ACCENTS.map((a) => (
            <label
              key={a.value}
              className="relative flex cursor-pointer items-center gap-2 rounded-md border border-rule px-2.5 py-1.5 text-sm text-ink has-checked:border-accent has-checked:bg-accent-subtle has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
            >
              <input
                type="radio"
                name="accent"
                value={a.value}
                checked={layout.accent === a.value}
                onChange={() => onChange({ accent: a.value })}
                className="sr-only"
              />
              <span aria-hidden="true" className="size-4 rounded-sm border border-black/10" style={{ backgroundColor: a.value }} />
              {a.name}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
