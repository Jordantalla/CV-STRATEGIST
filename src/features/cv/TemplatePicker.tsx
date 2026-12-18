import type { ReactNode } from "react";
import { TEMPLATES } from "../../core/cv/templates";
import type { CvTemplate } from "../../lib/ipc";
import { RadioGroup } from "../../ui/Field";

const ATS_TEXT = {
  safe: "Lecture par les logiciels de recrutement : sûre.",
  caution: "Lecture par les logiciels de recrutement : moins sûre avec certains logiciels anciens.",
} as const;

const OPTIONS = TEMPLATES.map((t, i) => ({
  value: t.id,
  label: i === 0 ? `${t.name} (recommandé)` : t.name,
  description: (
    <>
      {t.summary} <span className="text-ink">{ATS_TEXT[t.atsLevel]}</span>
    </>
  ),
}));

/** Choix du modèle de mise en page d'un CV (création et écran du CV). */
export function TemplatePicker({
  name,
  value,
  onChange,
  hint,
  className,
}: {
  name: string;
  value: CvTemplate;
  onChange: (value: CvTemplate) => void;
  hint?: ReactNode;
  className?: string;
}) {
  return <RadioGroup legend="Modèle" name={name} layout="stack" options={OPTIONS} value={value} onChange={onChange} hint={hint} className={className} />;
}
