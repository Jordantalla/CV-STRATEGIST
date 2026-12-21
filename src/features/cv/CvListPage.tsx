import { Copy, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { cvHref, goTo, hrefOf } from "../../app/routing";
import { userMessage } from "../../lib/errors";
import { cvs, jobTargets, NativeUnavailableError, type CvListItem, type CvTemplate, type JobTarget } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { RadioGroup, SelectField, TextField } from "../../ui/Field";
import { EmptyState, PageBody, PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { DeleteDialog } from "../profile/entries";
import { DEFAULT_TEMPLATE, templateInfo } from "../../core/cv/templates";
import { TemplatePicker } from "./TemplatePicker";

export const CV_TITLE_MAX = 120;

type Load =
  | { kind: "loading" }
  | { kind: "ready"; items: CvListItem[]; targets: JobTarget[] }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

async function load(): Promise<Load> {
  try {
    const [items, targets] = await Promise.all([cvs.list(), jobTargets.list()]);
    return { kind: "ready", items, targets };
  } catch (error) {
    if (error instanceof NativeUnavailableError) return { kind: "unavailable" };
    return { kind: "error", message: userMessage(error) };
  }
}

const dateFr = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

const START_OPTIONS = [
  { value: "full", label: "Tout le profil (vous retirerez ce qui ne sert pas)" },
  { value: "empty", label: "Un CV vide (vous ajouterez ce qui sert)" },
] as const;

/** Page « Mes CV » : les CV enregistrés, et la création d'un CV à partir du profil. */
export function CvListPage() {
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [title, setTitle] = useState("");
  const [targetId, setTargetId] = useState("");
  const [start, setStart] = useState<"full" | "empty">("full");
  const [template, setTemplate] = useState<CvTemplate>(DEFAULT_TEMPLATE);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState<CvListItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [duplicating, setDuplicating] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const refresh = useCallback(async () => setState(await load()), []);

  useEffect(() => {
    let cancelled = false;
    void load().then((s) => {
      if (!cancelled) setState(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function onTarget(id: string) {
    setTargetId(id);
    // Proposer un titre tiré de l'objectif, sans écraser une saisie.
    const target = state.kind === "ready" ? state.targets.find((t) => t.id === id) : undefined;
    if (target && title.trim() === "") setTitle(`CV ${target.title}`.slice(0, CV_TITLE_MAX));
  }

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    if (creating) return;
    setFormError(null);
    if (title.trim() === "") {
      setTitleError("Donnez un titre à ce CV, pour le retrouver (par exemple : CV Analyste GRC — Stage).");
      return;
    }
    setTitleError(null);
    setCreating(true);
    try {
      const cv = await cvs.create({ title, targetId: targetId || null, template, start });
      goTo(cvHref(cv.id));
    } catch (error) {
      setFormError(userMessage(error)); // la saisie est conservée
      setCreating(false);
    }
  }

  /** Duplique puis ouvre la copie : une copie indépendante se retouche aussitôt. */
  async function onDuplicate(item: CvListItem) {
    if (duplicating) return;
    setDuplicating(item.id);
    setListError(null);
    try {
      const copy = await cvs.duplicate(item.id);
      goTo(cvHref(copy.id));
    } catch (error) {
      setListError(userMessage(error));
      setDuplicating(null);
    }
  }

  async function onConfirmDelete() {
    if (!toDelete || deleting) return;
    setDeleting(true);
    setListError(null);
    try {
      await cvs.remove(toDelete.id);
      setToDelete(null);
      await refresh();
    } catch (error) {
      setToDelete(null);
      setListError(userMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Mes CV"
        description={"Chaque CV choisit, dans votre profil, ce qu'il montre et dans quel ordre. Le profil reste la source unique\u00a0: une correction faite dans le profil se retrouve dans vos CV."}
      />
      {state.kind === "unavailable" ? (
        <DesktopOnly />
      ) : (
        <PageBody>
          <Section id="cv-enregistres" title="CV enregistrés">
            <div aria-live="polite">
              {state.kind === "loading" && <p className="text-ink-muted">Chargement…</p>}
              {state.kind === "error" && (
                <Notice tone="danger" variant="block">
                  {state.message}
                </Notice>
              )}
              {listError && (
                <Notice tone="danger" variant="block" role="alert" className="mb-3">
                  {listError}
                </Notice>
              )}
              {state.kind === "ready" && state.items.length === 0 && (
                <EmptyState title="Aucun CV pour le moment.">Créez votre premier CV ci-dessous : il reprendra les informations de votre profil.</EmptyState>
              )}
              {state.kind === "ready" && state.items.length > 0 && (
                <ul aria-label="CV enregistrés" className="max-w-3xl divide-y divide-rule border-y border-rule">
                  {state.items.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <a href={cvHref(item.id)} className="font-semibold text-accent underline-offset-2 hover:underline">
                          {item.title}
                        </a>
                        <p className="text-sm text-ink-muted">
                          {item.offerTitle ? `Offre : ${item.offerTitle} · ` : ""}
                          {item.targetTitle ? `Objectif : ${item.targetTitle} · ` : ""}
                          {templateInfo(item.template).name} · modifié le {dateFr(item.updatedAt)}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                      <Button
                        variant="tertiary"
                        size="sm"
                        onClick={() => void onDuplicate(item)}
                        loading={duplicating === item.id}
                        loadingLabel="Duplication…"
                        disabled={duplicating !== null && duplicating !== item.id}
                        aria-label={`Dupliquer le CV ${item.title}`}
                        icon={<Copy aria-hidden="true" className="size-4" />}
                      >
                        Dupliquer
                      </Button>
                      <Button
                        variant="danger-tertiary"
                        size="sm"
                        onClick={() => setToDelete(item)}
                        aria-label={`Supprimer le CV ${item.title}`}
                        icon={<Trash2 aria-hidden="true" className="size-4" />}
                      >
                        Supprimer
                      </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>

          <Section
            id="nouveau-cv"
            title="Nouveau CV"
            description="Vous choisirez ensuite les rubriques, les entrées et les coordonnées affichées."
          >
            <form onSubmit={(e) => void onCreate(e)} className="flex max-w-3xl flex-col gap-4" noValidate>
              <div className="flex flex-wrap items-start gap-3">
                <TextField
                  label="Titre du CV"
                  hint="Pour vous y retrouver ; il n'apparaît pas sur le CV."
                  value={title}
                  onChange={(e) => setTitle(e.currentTarget.value)}
                  maxLength={CV_TITLE_MAX}
                  required
                  error={titleError}
                  className="min-w-64 flex-1"
                />
                <SelectField
                  label="Objectif visé"
                  optional
                  hint={
                    state.kind === "ready" && state.targets.length === 0 ? (
                      <>
                        Aucun objectif : <a href={hrefOf("objectifs")} className="text-accent underline underline-offset-2">en ajouter un</a>.
                      </>
                    ) : (
                      "Le poste auquel ce CV est destiné."
                    )
                  }
                  value={targetId}
                  onChange={(e) => onTarget(e.currentTarget.value)}
                  className="w-64"
                >
                  <option value="">Aucun</option>
                  {state.kind === "ready" &&
                    state.targets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                </SelectField>
              </div>
              <TemplatePicker
                name="modele-nouveau"
                value={template}
                onChange={setTemplate}
                hint={"Il ne change que la présentation\u00a0: vous pourrez en changer à tout moment, sans rien perdre."}
              />
              <RadioGroup legend="Point de départ" name="depart" options={START_OPTIONS} value={start} onChange={setStart} />
              {formError && (
                <Notice tone="danger" role="alert">
                  {formError}
                </Notice>
              )}
              <div>
                <Button
                  type="submit"
                  variant="primary"
                  loading={creating}
                  loadingLabel="Création…"
                  disabled={state.kind !== "ready"}
                  icon={<Plus aria-hidden="true" className="size-4" />}
                >
                  Créer le CV
                </Button>
              </div>
            </form>
          </Section>
        </PageBody>
      )}
      {toDelete && (
        <DeleteDialog
          title="Supprimer ce CV ?"
          onCancel={() => setToDelete(null)}
          onConfirm={() => void onConfirmDelete()}
          busy={deleting}
        >
          Le CV « {toDelete.title} » sera supprimé définitivement. Votre profil n'est pas modifié.
        </DeleteDialog>
      )}
    </>
  );
}
