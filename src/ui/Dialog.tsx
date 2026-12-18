import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Boîte de dialogue modale, fondée sur l'élément natif `<dialog>` :
 * piège du focus, touche Échap et retour du focus fournis par le navigateur.
 * À réserver aux interruptions justifiées (confirmation d'une perte de données).
 */
export function Dialog({
  title,
  children,
  actions,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  /** Boutons ; le premier élément avec `autoFocus` reçoit le focus. */
  actions: ReactNode;
  /** Échap ou clic hors de la boîte : équivaut à l'action la plus sûre. */
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        // Clic sur le fond (l'élément <dialog> lui-même, hors du contenu).
        if (e.target === e.currentTarget) onCancel();
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-rule bg-surface p-0 text-ink shadow-overlay backdrop:bg-ink/30"
    >
      <div className="flex flex-col gap-3 p-5">
        <h2 id={titleId} className="font-serif text-xl font-semibold">
          {title}
        </h2>
        <div id={bodyId} className="text-ink">
          {children}
        </div>
        <div className="mt-2 flex flex-wrap justify-end gap-2">{actions}</div>
      </div>
    </dialog>
  );
}
