import { ArrowRightLeft, Eye, History, RotateCcw, Save, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { CvSide } from "../../core/cv/compare";
import { versionDate } from "../../core/cv/versions";
import { userMessage } from "../../lib/errors";
import { cvVersions, VERSION_LABEL_MAX, VERSIONS_MAX, type AtsReport, type CvRenderData, type CvVersion, type CvVersionSummary } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { DeleteDialog } from "../profile/entries";
import { CvCompare } from "./CvCompare";

type List = { kind: "loading" } | { kind: "ready"; items: CvVersionSummary[] } | { kind: "error"; message: string };

/**
 * Versions enregistrées d'un CV (L9, D-024) : une version fige le CV tel
 * qu'il est enregistré. Elle s'affiche dans l'aperçu (et s'exporte telle
 * quelle), se restaure dans le CV, ou se supprime.
 */
export function CvVersions({
  cvId,
  render,
  current,
  report,
  saved,
  suggestion,
  viewingId,
  onView,
  onRestore,
  announce,
}: {
  cvId: string;
  /** Contenu résolu actuel : figé dans la version. */
  render: CvRenderData | null;
  /** CV en cours tel qu'il s'affiche, pour la comparaison ; `null` s'il ne peut pas être rendu. */
  current: CvSide | null;
  /** Contrôle ATS de ce contenu, gardé avec la version. */
  report: () => AtsReport;
  /** Le CV affiché est entièrement enregistré (sinon la version ne refléterait pas l'écran). */
  saved: boolean;
  suggestion: string;
  viewingId: string | null;
  onView: (version: CvVersion | null) => void;
  onRestore: (version: CvVersion) => void;
  announce: (message: string) => void;
}) {
  const [list, setList] = useState<List>({ kind: "loading" });
  const [label, setLabel] = useState(suggestion);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<CvVersionSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [comparing, setComparing] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setList({ kind: "ready", items: await cvVersions.list(cvId) });
    } catch (error) {
      setList({ kind: "error", message: userMessage(error) });
    }
  }, [cvId]);

  useEffect(() => {
    let cancelled = false;
    cvVersions
      .list(cvId)
      .then((items) => {
        if (!cancelled) setList({ kind: "ready", items });
      })
      .catch((error: unknown) => {
        if (!cancelled) setList({ kind: "error", message: userMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [cvId]);

  const full = list.kind === "ready" && list.items.length >= VERSIONS_MAX;

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    if (creating || !render || !saved) return;
    setFailure(null);
    if (label.trim() === "") {
      setLabelError("Nommez cette version (par exemple : Envoyée à Société fictive).");
      return;
    }
    setLabelError(null);
    setCreating(true);
    try {
      const v = await cvVersions.create(cvId, label, render, report());
      setLabel("");
      await refresh();
      announce(`Version « ${v.label} » enregistrée.`);
    } catch (error) {
      setFailure(userMessage(error));
    } finally {
      setCreating(false);
    }
  }

  /** Charge la version complète puis exécute l'action (afficher ou restaurer). */
  async function withVersion(id: string, action: (v: CvVersion) => void) {
    if (busy) return;
    setBusy(id);
    setFailure(null);
    try {
      action(await cvVersions.get(id));
    } catch (error) {
      setFailure(userMessage(error));
    } finally {
      setBusy(null);
    }
  }

  async function onConfirmDelete() {
    if (!toDelete || deleting) return;
    setDeleting(true);
    setFailure(null);
    try {
      await cvVersions.remove(toDelete.id);
      if (viewingId === toDelete.id) onView(null);
      if (comparing === toDelete.id) setComparing(null);
      announce(`Version « ${toDelete.label} » supprimée.`);
      setToDelete(null);
      await refresh();
    } catch (error) {
      setToDelete(null);
      setFailure(userMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Section
      id="cv-versions"
      title="Versions enregistrées"
      description={
        "Une version fige ce CV tel qu'il est : contenu, ordre, mise en page et contrôle ATS. Elle ne change plus, même si vous modifiez le profil ou le CV. Gardez-en une pour chaque candidature envoyée."
      }
    >
      <div className="flex flex-col gap-4">
        <form onSubmit={(e) => void onCreate(e)} noValidate className="flex flex-wrap items-end gap-3">
          <TextField
            label="Nom de la version"
            value={label}
            onChange={(e) => setLabel(e.currentTarget.value)}
            maxLength={VERSION_LABEL_MAX}
            required
            error={labelError}
            className="min-w-56 flex-1"
          />
          <Button
            type="submit"
            variant="secondary"
            loading={creating}
            loadingLabel="Enregistrement…"
            disabled={!saved || !render || full}
            icon={<Save aria-hidden="true" className="size-4" />}
          >
            Enregistrer une version
          </Button>
        </form>
        {!render ? (
          <p className="text-sm text-ink-muted">Renseignez votre nom dans Identité pour pouvoir enregistrer une version.</p>
        ) : !saved ? (
          <p className="text-sm text-ink-muted">Disponible dès que les modifications en cours sont enregistrées.</p>
        ) : full ? (
          <p className="text-sm text-ink-muted">
            {VERSIONS_MAX} versions au maximum par CV : supprimez-en une pour en enregistrer une nouvelle.
          </p>
        ) : null}
        {failure && (
          <Notice tone="danger" role="alert">
            {failure}
          </Notice>
        )}

        {list.kind === "loading" && <p className="text-ink-muted">Chargement…</p>}
        {list.kind === "error" && (
          <Notice tone="danger" variant="block">
            {list.message}
          </Notice>
        )}
        {list.kind === "ready" && list.items.length === 0 && (
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <History aria-hidden="true" className="size-4" />
            Aucune version enregistrée pour ce CV.
          </p>
        )}
        {list.kind === "ready" && list.items.length > 0 && (
          <ol aria-label="Versions de ce CV" className="flex flex-col divide-y divide-rule border-y border-rule">
            {list.items.map((v) => {
              const viewing = viewingId === v.id;
              return (
                <li key={v.id} className={`flex flex-wrap items-center justify-between gap-2 py-2 ${viewing ? "bg-accent-subtle -mx-2 px-2" : ""}`}>
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">
                      {v.label}
                      {viewing && <span className="font-normal text-ink-muted"> (affichée dans l'aperçu)</span>}
                    </p>
                    <p className="text-sm text-ink-muted">
                      <time dateTime={v.createdAt}>{versionDate(v.createdAt)}</time>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`${viewing ? "Masquer" : "Afficher"} la version ${v.label}`}
                      loading={busy === v.id}
                      loadingLabel="Chargement…"
                      icon={<Eye aria-hidden="true" className="size-4" />}
                      onClick={() => (viewing ? onView(null) : void withVersion(v.id, onView))}
                    >
                      {viewing ? "Masquer" : "Afficher"}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`Restaurer la version ${v.label}`}
                      disabled={busy !== null}
                      icon={<RotateCcw aria-hidden="true" className="size-4" />}
                      onClick={() => void withVersion(v.id, onRestore)}
                    >
                      Restaurer
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`Comparer la version ${v.label}`}
                      icon={<ArrowRightLeft aria-hidden="true" className="size-4" />}
                      onClick={() => setComparing(v.id)}
                    >
                      Comparer
                    </Button>
                    <Button
                      size="sm"
                      variant="danger-tertiary"
                      aria-label={`Supprimer la version ${v.label}`}
                      icon={<Trash2 aria-hidden="true" className="size-4" />}
                      onClick={() => setToDelete(v)}
                    >
                      Supprimer
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {comparing && list.kind === "ready" && list.items.some((v) => v.id === comparing) && (
          <CvCompare key={comparing} versions={list.items} first={comparing} current={current} onClose={() => setComparing(null)} />
        )}
      </div>
      {toDelete && (
        <DeleteDialog title="Supprimer cette version ?" onCancel={() => setToDelete(null)} onConfirm={() => void onConfirmDelete()} busy={deleting}>
          La version « {toDelete.label} » du {versionDate(toDelete.createdAt)} sera supprimée définitivement. Le CV n'est pas modifié.
        </DeleteDialog>
      )}
    </Section>
  );
}
