import { Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { hrefOf, type RouteId } from "../../app/routing";
import { useLeaveGuard } from "../../app/useRoute";
import { fieldMessage, userMessage } from "../../lib/errors";
import { CommandError, NativeUnavailableError } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { Dialog } from "../../ui/Dialog";
import { EmptyState, PageHeader } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";

/*
 * Éléments communs aux rubriques du profil faites d'une liste d'entrées
 * (formations, expériences, compétences, certifications, projets, langues) :
 * chargement, une seule entrée modifiée à la fois, suppression confirmée,
 * protection des modifications non enregistrées et gestion du focus.
 */

const TABS: { id: RouteId; label: string }[] = [
  { id: "profil", label: "Identité" },
  { id: "profil/formations", label: "Formations" },
  { id: "profil/experiences", label: "Expériences" },
  { id: "profil/competences", label: "Compétences" },
  { id: "profil/certifications", label: "Certifications" },
  { id: "profil/projets", label: "Projets" },
  { id: "profil/langues", label: "Langues" },
  { id: "profil/a-completer", label: "À compléter" },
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
    /** Relit la liste après une modification faite hors du formulaire (déplacement d'une carte). */
    reload: async () => setLoad(await fetchList()),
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

/** Entrée de la liste : titre (h3, ou h4 sous un groupe), lignes de détail, actions. */
export function EntryRow({
  id,
  title,
  meta,
  children,
  actions,
  level = 3,
}: {
  id: string;
  title: string;
  meta: ReactNode;
  children?: ReactNode;
  actions: ReactNode;
  level?: 3 | 4;
}) {
  const Heading = level === 3 ? "h3" : "h4";
  return (
    <li data-entry={id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-t border-rule py-4 first:border-t-0 first:pt-0">
      <div className="min-w-0 max-w-[70ch] flex-1">
        <Heading className="font-semibold text-ink">{title}</Heading>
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

// --- Page d'entrées générique ----------------------------------------------------

export interface EditorCallbacks<T> {
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
  onSaved: (item: T) => void;
}

export interface EntriesPageProps<T extends { id: string }> {
  /** Rubrique du profil : affiche les onglets du profil. Absent pour les autres pages. */
  route?: RouteId;
  title: string;
  description: ReactNode;
  api: EntriesApi<T>;
  text: {
    add: string;
    saved: string;
    deleted: string;
    loading: string;
    emptyTitle: string;
    emptyText: ReactNode;
    listLabel: string;
    deleteTitle: string;
  };
  /** Article et nom de l'entité, pour les libellés accessibles : « la formation », « l'expérience ». */
  entity: string;
  nameOf: (item: T) => string;
  deleteText: (item: T) => string;
  renderMeta: (item: T) => ReactNode;
  renderBody?: (item: T) => ReactNode;
  renderEditor: (initial: T | null, callbacks: EditorCallbacks<T>) => ReactNode;
  /** Regroupe les entrées consécutives (la liste arrive triée) sous un titre de niveau 3. */
  groupOf?: (item: T) => string;
  /** Autres façons d'ajouter une entrée, à côté du bouton d'ajout ; `open` ouvre le formulaire. */
  moreActions?: (open: () => void) => ReactNode;
  /** Lecture d'un fichier en cours : aucun autre formulaire ne peut s'ouvrir avant la fin. */
  busy?: boolean;
  /** Contenu entre le bouton d'ajout et la liste (aide, avertissement). */
  intro?: ReactNode;
}

/** Page (rubrique du profil, offres) faite d'une liste d'entrées modifiables une à une. */
export function EntriesPage<T extends { id: string }>(props: EntriesPageProps<T>) {
  const { text, entity, nameOf } = props;
  const s = useEntries(props.api, { saved: text.saved, deleted: text.deleted });

  const header = (
    <>
      <PageHeader title={props.title} description={props.description} />
      {props.route && <ProfileTabs current={props.route} />}
    </>
  );

  if (s.load.kind !== "ready") {
    return (
      <>
        {header}
        <div aria-live="polite">
          {s.load.kind === "loading" && <p className="text-ink-muted">{text.loading}</p>}
          {s.load.kind === "unavailable" && <DesktopOnly />}
          {s.load.kind === "error" && (
            <Notice tone="danger" variant="block">
              {s.load.message}
            </Notice>
          )}
        </div>
      </>
    );
  }

  const callbacks: EditorCallbacks<T> = { onDirtyChange: s.setDirty, onCancel: s.close, onSaved: (item) => void s.saved(item) };
  const level = props.groupOf ? 4 : 3;
  const row = (item: T) =>
    s.editing === item.id ? (
      <li key={item.id} className="py-2">
        {props.renderEditor(item, callbacks)}
      </li>
    ) : (
      <EntryRow
        key={item.id}
        id={item.id}
        level={level}
        title={nameOf(item)}
        meta={props.renderMeta(item)}
        actions={
          s.editing === null && (
            <>
              <Button
                variant="tertiary"
                data-focus={focusKey.edit(item.id)}
                icon={<Pencil aria-hidden="true" className="size-4" />}
                aria-label={`Modifier ${entity} ${nameOf(item)}`}
                onClick={() => s.open(item.id)}
                disabled={props.busy}
              >
                Modifier
              </Button>
              <Button
                variant="danger-tertiary"
                icon={<Trash2 aria-hidden="true" className="size-4" />}
                aria-label={`Supprimer ${entity} ${nameOf(item)}`}
                onClick={() => s.askDelete(item)}
                disabled={props.busy}
              >
                Supprimer
              </Button>
            </>
          )
        }
      >
        {props.renderBody?.(item)}
      </EntryRow>
    );

  const items = s.load.items;
  const groups: { label: string; items: T[] }[] = [];
  if (props.groupOf) {
    for (const item of items) {
      const label = props.groupOf(item);
      const last = groups.at(-1);
      if (last?.label === label) last.items.push(item);
      else groups.push({ label, items: [item] });
    }
  }

  return (
    <>
      {header}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {s.editing === null && (
            <Button variant="primary" data-focus={focusKey.add} icon={<Plus aria-hidden="true" className="size-4" />} onClick={() => s.open("new")} disabled={props.busy}>
              {text.add}
            </Button>
          )}
          {s.editing === null && props.moreActions?.(() => s.open("new"))}
          <div aria-live="polite" className="min-w-0">
            {s.notice && (
              <Notice tone={s.notice.ok ? "success" : "danger"} role={s.notice.ok ? "status" : "alert"}>
                {s.notice.text}
              </Notice>
            )}
          </div>
        </div>
        {props.intro}

        {s.editing === "new" && props.renderEditor(null, callbacks)}

        {items.length === 0 && s.editing === null ? (
          <EmptyState title={text.emptyTitle}>{text.emptyText}</EmptyState>
        ) : props.groupOf ? (
          <div aria-label={text.listLabel} role="region" className="flex flex-col gap-6">
            {groups.map((g) => (
              <div key={g.label}>
                <h3 className="mb-2 font-serif text-lg font-semibold text-ink">{g.label}</h3>
                <ul aria-label={g.label} className="flex flex-col">
                  {g.items.map(row)}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <ul aria-label={text.listLabel} className="flex flex-col">
            {items.map(row)}
          </ul>
        )}
      </div>

      {s.pendingDelete && (
        <DeleteDialog title={text.deleteTitle} onCancel={s.cancelDelete} onConfirm={() => void s.confirmDelete()} busy={s.deleting}>
          {props.deleteText(s.pendingDelete)} Cette action est définitive.
        </DeleteDialog>
      )}
    </>
  );
}

// --- Formulaire d'une entrée ---------------------------------------------------------

interface FormOptions<V, C extends { errors: Record<string, string> }, R> extends EditorCallbacks<R> {
  /** Formulaire de l'éditeur (créé par l'appelant : la règle react-hooks/refs interdit de le lire dans l'objet rendu). */
  formRef: RefObject<HTMLFormElement | null>;
  initial: V;
  /** Contenu préparé (lu dans un fichier) : à enregistrer même sans autre saisie. */
  startsDirty?: boolean;
  validate: (values: V) => C;
  /** Ordre des champs à l'écran : le focus va au premier en erreur. */
  order: readonly string[];
  /** Limites en caractères, pour les messages « trop long ». */
  limits?: Record<string, number>;
  /** Premier champ à recevoir le focus à l'ouverture (attribut `name`). */
  firstField: string;
  save: (values: V, checked: C) => Promise<R>;
  /** Message propre à la rubrique, prioritaire sur le message général. */
  message?: (field: string, code: string) => string | undefined;
  /** Sélecteur d'un autre élément en erreur (sous-éléments), après les champs. */
  extraInvalid?: (checked: C) => string | null;
}

/**
 * État et envoi d'un formulaire d'entrée : erreurs affichées après le premier
 * envoi, focus sur la première erreur, refus du processus natif signalé au
 * champ, saisie conservée en cas d'échec, modifications signalées à la page.
 */
export function useEntryForm<V, C extends { errors: Record<string, string> }, R>(o: FormOptions<V, C, R>) {
  const [values, setValues] = useState<V>(o.initial);
  const [submitted, setSubmitted] = useState(false);
  const [server, setServer] = useState<{ field: string; code: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const initialJson = useRef(JSON.stringify(o.initial));
  const { onDirtyChange, firstField, formRef, startsDirty = false } = o;

  useEffect(() => {
    onDirtyChange(startsDirty || JSON.stringify(values) !== initialJson.current);
  }, [values, onDirtyChange, startsDirty]);

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>(`[name="${firstField}"]`)?.focus();
  }, [firstField, formRef]);

  const checked = o.validate(values);
  const messageOf = (field: string, code: string) => o.message?.(field, code) ?? fieldMessage(field, code, o.limits?.[field]);

  const errorOf = (field: string): string | null => {
    const code = submitted ? checked.errors[field] : undefined;
    if (code) return messageOf(field, code);
    if (server?.field === field) return messageOf(field, server.code);
    return null;
  };

  const update = (change: (v: V) => V) => {
    setValues(change);
    setServer(null);
    setFailure(null);
  };
  const set = <K extends keyof V>(key: K, value: V[K]) => update((v) => ({ ...v, [key]: value }));

  const focus = (selector: string) => formRef.current?.querySelector<HTMLElement>(selector)?.focus();

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSubmitted(true);
    setFailure(null);
    setServer(null);
    const first = o.order.find((f) => checked.errors[f]);
    const extra = o.extraInvalid?.(checked) ?? null;
    if (first || extra) {
      focus(first ? `[name="${first}"]` : (extra ?? ""));
      return;
    }
    setSaving(true);
    try {
      o.onSaved(await o.save(values, checked));
    } catch (error) {
      if (error instanceof CommandError && error.payload.kind === "validation") {
        setServer({ field: error.payload.field, code: error.payload.code });
        focus(`[name="${error.payload.field}"]`);
      } else {
        setFailure(userMessage(error)); // la saisie est conservée
      }
    } finally {
      setSaving(false);
    }
  }

  const hasErrors = Object.keys(checked.errors).length > 0 || (o.extraInvalid?.(checked) ?? null) !== null;
  return { values, set, update, checked, errorOf, messageOf, submitted, server, failure, saving, onSubmit, hasErrors };
}

/** Bas de formulaire : erreurs générales, Enregistrer, Annuler. */
export function EditorFooter({
  form,
  notSaved,
  submitLabel,
  onCancel,
}: {
  form: { submitted: boolean; hasErrors: boolean; failure: string | null; saving: boolean };
  /** « La formation n'a pas été enregistrée » */
  notSaved: string;
  submitLabel: string;
  onCancel: () => void;
}) {
  return (
    <>
      {form.submitted && form.hasErrors && (
        <Notice tone="danger" role="alert">
          {notSaved} : corrigez les champs signalés.
        </Notice>
      )}
      {form.failure && (
        <Notice tone="danger" role="alert">
          {form.failure}
        </Notice>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="primary" loading={form.saving} loadingLabel="Enregistrement…">
          {submitLabel}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={form.saving}>
          Annuler
        </Button>
      </div>
    </>
  );
}
