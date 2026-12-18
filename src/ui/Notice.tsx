import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export type Tone = "info" | "success" | "warning" | "danger";

const ICONS: Record<Tone, LucideIcon> = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleAlert,
};

/** Préfixe lu par les lecteurs d'écran : l'état ne dépend jamais de la couleur seule. */
const SR_PREFIX: Record<Tone, string> = {
  info: "Information : ",
  success: "Réussite : ",
  warning: "Attention : ",
  danger: "Erreur : ",
};

const INLINE: Record<Tone, string> = {
  info: "text-ink",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

const ICON_COLOR: Record<Tone, string> = {
  info: "text-info",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

const BLOCK: Record<Tone, string> = {
  info: "bg-info-subtle border-info",
  success: "bg-success-subtle border-success",
  warning: "bg-warning-subtle border-warning",
  danger: "bg-danger-subtle border-danger",
};

interface Props {
  tone: Tone;
  children: ReactNode;
  /**
   * `inline` : une ligne sous un champ ou une action.
   * `block` : message de page ou de section, sur fond teinté.
   */
  variant?: "inline" | "block";
  /** `alert` pour une erreur qui interrompt ; `status` pour un résultat ; rien sinon. */
  role?: "alert" | "status";
  id?: string;
  className?: string;
}

/** Message d'état : icône + texte, jamais la couleur seule (WCAG 1.4.1). */
export function Notice({ tone, children, variant = "inline", role, id, className = "" }: Props) {
  const Icon = ICONS[tone];
  const layout =
    variant === "block"
      ? `rounded-md border-l-[3px] px-3 py-2.5 text-ink ${BLOCK[tone]}`
      : `text-sm ${INLINE[tone]}`;
  return (
    <div id={id} role={role} className={`flex items-start gap-2 ${layout} ${className}`}>
      <Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${ICON_COLOR[tone]}`} />
      <div className="min-w-0">
        <span className="sr-only">{SR_PREFIX[tone]}</span>
        <div>{children}</div>
      </div>
    </div>
  );
}
