import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { hrefOf, type RouteId } from "../../app/routing";
import { useLeaveGuard } from "../../app/useRoute";
import { userMessage } from "../../lib/errors";
import { NativeUnavailableError } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";

/*
 * Éléments communs aux rubriques du profil faites d'une liste d'entrées
 * (formations, expériences ; compétences, projets… au lot L4) :
 * chargement, une seule entrée modifiée à la fois, suppression confirmée,
 * protection des modifications non enregistrées et gestion du focus.
 */

const TABS: { id: RouteId; label: string }[] = [
  { id: "profil", label: "Identité et présentation" },
  { id: "profil/formations", label: "Formations" },
  { id: "profil/experiences", label: "Expériences" },
];

/** Rubriques du profil, sous le titre de la page. */
export function ProfileTabs({ current }: { current: RouteId }) {
  return (
    <nav aria-label="Rubriques du profil" className="-mt-2 border-b border-rule">
      <ul className="flex flex-wrap gap-x-6">
        {TABS.map((tab) => {
          const active = tab.id === current;
          return (
            <li key={tab.id}>
              <a
                href={hrefOf(tab.id)}
                aria-current={active ? "page" : undefined}
                className={`-mb-px inline-block border-b-2 py-2 transition-colors duration-150 ${
                  active ? "border-accent font-semibold text-accent" : "border-transparent text-ink-muted hover:border-border-strong hover:text-ink"
                }`}
              >
                {tab.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

type Load<T> = { kind: "loading" } | { kind: "ready"; items: T[] } | { kind: "unavailable" } | { kind: "error"; message: string };

export interface EntriesApi<T> {
  list: () => Promise<T[]>;
  remove: (id: string) => Promise<null>;
}

/** Valeur d'attribut `data-focus` des éléments à refocaliser. */
export const focusKey = {
  add: "ajouter",
  edit: (id: string) => `modifier-${id}`,
};

export function useEntries<T extends { id: string }>(api: EntriesApi<T>, labels: { saved: string; deleted: string }) {
  const [load, setLoad] = useState<Load<T>>({ kind: "loading" });
  const [editing, setEditing] = useState<null | "new" | string>(null);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<T | null>(null);
  const [deleting, setDeleting] = useState(false);
  // Cible du focus après la prochaine mise à jour de l'affichage (toujours liée à un changement d'état).
  const focusTarget = useRef<string | null>(null);
  const setFocusTarget = (key: string) => {
    focusTarget.current = key;
  };

  const fetchList = useCallback(async (): Promise<Load<T>> => {
    try {
      return { kind: "ready", items: await api.list() };
    } catch (error) {
      return error instanceof NativeUnavailableError ? { kind: "unavailable" } : { kind: "error", message: userMessage(error) };
    }
  }, [api]);

  useEffect(() => {
    let cancelled = false;
    void fetchList().then((state) => {
      if (!cancelled) setLoad(state);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchList]);

  useLeaveGuard(editing !== null && dirty);

  // Après une action, le focus revient à un endroit prévisible (jamais au début du document).
  useEffect(() => {
    if (!focusTarget.current) return;
    // La cible peut n'apparaître qu'au rendu suivant (liste rechargée) : on attend qu'elle existe.
    const target = document.querySelector<HTMLElement>(`[data-focus="${focusTarget.current}"]`);
    if (!target) return;
    target.focus();
    focusTarget.current = null;
  });

  const open = (target: "new" | string) => {
    setNotice(null);
    setDirty(false);
    setEditing(target);
  };

  const close = () => {
    const target = editing;
    setEditing(null);
    setDirty(false);
    setFocusTarget(target === "new" || target === null ? focusKey.add : focusKey.edit(target));
  };

  const saved = async (item: T) => {
    setEditing(null);
    setDirty(false);
    setLoad(await fetchList()); // la liste est retriée par le processus natif
    setNotice({ ok: true, text: labels.saved });
    setFocusTarget(focusKey.edit(item.id));
  };

  const confirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await api.remove(pendingDelete.id);
      setLoad(await fetchList());
      setNotice({ ok: true, text: labels.deleted });
      setPendingDelete(null);
      setFocusTarget(focusKey.add);
    } catch (error) {
      setPendingDelete(null);
      setNotice({ ok: false, text: userMessage(error) });
    } finally {
      setDeleting(false);
    }
  };

  return {
    load,
    editing,
    open,
    close,
    saved,
    setDirty,
    notice,
    pendingDelete,
    askDelete: (item: T) => {
      setNotice(null);
      setPendingDelete(item);
    },
    cancelDelete: () => {
      const item = pendingDelete;
      setPendingDelete(null);
      if (item) setFocusTarget(focusKey.edit(item.id));
    },
    confirmDelete,
    deleting,
  };
}

/** Confirmation d'une suppression définitive. */
export function DeleteDialog({
  title,
  children,
  onCancel,
  onConfirm,
  busy,
}: {
  title: string;
  children: ReactNode;
  onCancel: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  return (
    <Dialog
      title={title}
      onCancel={onCancel}
      actions={
        <>
          <Button variant="secondary" onClick={onCancel} autoFocus>
            Annuler
          </Button>
          <Button variant="danger" onClick={onConfirm} loading={busy} loadingLabel="Suppression…">
            Supprimer
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}

/** Entrée de la liste : titre (h3), lignes de détail, actions. */
export function EntryRow({
  id,
  title,
  meta,
  children,
  actions,
}: {
  id: string;
  title: string;
  meta: ReactNode;
  children?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <li data-entry={id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-t border-rule py-4 first:border-t-0 first:pt-0">
      <div className="min-w-0 max-w-[70ch] flex-1">
        <h3 className="font-semibold text-ink">{title}</h3>
        <div className="text-ink-muted">{meta}</div>
        {children}
      </div>
      <div className="flex shrink-0 gap-3">{actions}</div>
    </li>
  );
}

/** Cadre du formulaire d'une entrée, à la place de l'entrée modifiée (ou en tête pour une nouvelle). */
export function EditorFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-md border border-border-strong bg-surface p-5">
      <h3 className="mb-4 font-serif text-lg font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}
