import { useEffect, useRef, type ReactNode } from "react";
import { hasNavigated } from "../app/useRoute";

/**
 * En-tête de page. Après un changement de page, le titre reçoit le focus pour
 * que les lecteurs d'écran annoncent la nouvelle page et que la tabulation
 * reparte du contenu (et non du menu).
 */
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} — CV Strategist`;
    // Titre modifié pendant la saisie (nom du CV enregistré tout seul) : ne pas sortir du champ.
    if (document.activeElement?.matches("input, textarea, select")) return;
    if (hasNavigated()) ref.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-4">
      <div className="min-w-0">
        <h1 ref={ref} tabIndex={-1} className="font-serif text-2xl font-semibold text-ink focus:outline-none">
          {title}
        </h1>
        {description && <p className="mt-1 max-w-[70ch] text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex max-w-full shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** Corps de page : suite de sections séparées par un filet (le premier filet est omis). */
export function PageBody({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-8">{children}</div>;
}

/** Section de page : titre de niveau 2, description facultative, séparée par un filet. */
export function Section({
  id,
  title,
  description,
  children,
  className = "",
}: {
  id: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const headingId = `${id}-titre`;
  return (
    <section aria-labelledby={headingId} className={`border-t border-rule pt-5 first:border-t-0 first:pt-0 ${className}`}>
      <h2 id={headingId} className="font-serif text-xl font-semibold text-ink">
        {title}
      </h2>
      {description && <p className="mt-1 max-w-[70ch] text-ink-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** État vide : ce qui manque, pourquoi, et l'action pour avancer. */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-border-strong px-4 py-6 text-center">
      <p className="font-semibold text-ink">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-[60ch] text-ink-muted">{children}</p>}
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  );
}
