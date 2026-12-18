import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "secondary" | "tertiary" | "danger" | "danger-secondary" | "danger-tertiary";

const VARIANTS: Record<ButtonVariant, string> = {
  // Action principale de l'écran : une seule par zone.
  primary: "bg-accent text-white hover:bg-accent-hover",
  secondary: "border border-border-strong bg-surface text-ink hover:bg-sunken",
  // Action discrète (annuler, lien d'action dans une liste).
  tertiary: "text-accent underline-offset-2 hover:underline",
  // Confirmation d'une action destructrice.
  danger: "bg-danger text-white hover:bg-danger-hover",
  // Ouverture d'une action destructrice (qui demande ensuite confirmation).
  "danger-secondary": "border border-danger bg-surface text-danger hover:bg-danger-subtle",
  // Action destructrice discrète dans une liste.
  "danger-tertiary": "text-danger underline-offset-2 hover:underline",
};

const SIZES = {
  md: "h-9 text-base",
  sm: "h-8 text-sm",
} as const;

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  variant?: ButtonVariant;
  size?: keyof typeof SIZES;
  /** Action en cours : le bouton est désactivé et le libellé remplacé. */
  loading?: boolean;
  /** Libellé affiché pendant `loading` (par défaut : le libellé normal). */
  loadingLabel?: string;
  icon?: ReactNode;
  children: ReactNode;
}

/**
 * Bouton du design system. `type="button"` par défaut : un bouton n'envoie un
 * formulaire que si on le demande explicitement.
 */
export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  loadingLabel,
  icon,
  children,
  className = "",
  disabled,
  type = "button",
  ...rest
}: Props) {
  const subtle = variant === "tertiary" || variant === "danger-tertiary";
  const padding = subtle ? "px-1" : size === "md" ? "px-3.5" : "px-3";
  return (
    <button
      type={type}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-semibold whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55 ${SIZES[size]} ${VARIANTS[variant]} ${padding} ${className}`}
      {...rest}
    >
      {loading ? <Spinner /> : icon}
      {loading && loadingLabel ? loadingLabel : children}
    </button>
  );
}
