import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { hrefOf, offerHref, versionHref } from "../../app/routing";
import {
  applyFilters,
  dayLabel,
  dueFollowUps,
  GROUP_LABEL,
  inGroup,
  NO_FILTERS,
  type Group,
  STATUS_LABEL,
  today,
  withStatus,
  type Filters,
} from "../../core/applications/applications";
import { APPLICATION_STATUSES, applications, cvs, cvVersions, jobOffers, type Application, type ApplicationStatus, type JobOffer } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { RadioGroup, SelectField, TextField } from "../../ui/Field";
import { EmptyState, PageHeader } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { DeleteDialog, focusKey, useEntries, type EditorCallbacks } from "../profile/entries";
import { CONTRACT_LABEL } from "../targets/labels";
import { userMessage } from "../../lib/errors";
import { ApplicationEditor, type VersionGroup } from "./ApplicationEditor";
import { ApplicationsBoard } from "./ApplicationsBoard";
import { FollowUp } from "./FollowUp";

const API = { list: applications.list, remove: applications.remove };

type View = "table" | "board";
const VIEW_KEY = "cv-strategist.candidatures.vue";
/** Vue choisie la dernière fois ; le tableau par défaut (D-040). */
function readView(): View {
  try {
    return window.localStorage.getItem(VIEW_KEY) === "board" ? "board" : "table";
  } catch {
    return "table";
  }
}
const LINK = "text-accent underline underline-offset-2";
const nameOf = (a: Application) => `${a.position} — ${a.company}`;
const eventDay = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

/** Offres et versions de CV, pour le formulaire ; leur absence n'empêche pas de suivre ses candidatures. */
function useLinks() {
  const [offers, setOffers] = useState<JobOffer[]>([]);
  const [versions, setVersions] = useState<VersionGroup[]>([]);
  useEffect(() => {
    let cancelled = false;
    jobOffers.list().then(
      (list) => !cancelled && setOffers(list),
      (error: unknown) => console.error("Lecture des offres échouée", error),
    );
    cvs
      .list()
      .then((list) => Promise.all(list.map(async (cv) => ({ cvTitle: cv.title, versions: await cvVersions.list(cv.id) }))))
      .then(
        (groups) => !cancelled && setVersions(groups),
        (error: unknown) => console.error("Lecture des versions échouée", error),
      );
    return () => {
      cancelled = true;
    };
  }, []);
  return { offers, versions };
}

/** Cellule : en colonne étroite, le titre de la colonne est écrit devant la valeur. */
function Cell({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <td className={`py-3 pr-4 align-top @max-2xl:block @max-2xl:py-1 ${className}`}>
      <span className="font-semibold text-ink @2xl:hidden">{label} : </span>
      {children}
    </td>
  );
}

/** Ouvre le lien de l'offre dans le navigateur ; le résultat est dit à côté du bouton. */
function OpenUrl({ a }: { a: Application }) {
  const [state, setState] = useState<{ busy: boolean; message: string | null; ok: boolean }>({ busy: false, message: null, ok: true });
  const open = async () => {
    setState({ busy: true, message: null, ok: true });
    try {
      await applications.openUrl(a.id);
      setState({ busy: false, message: "Lien ouvert dans votre navigateur.", ok: true });
    } catch (error) {
      setState({ busy: false, message: userMessage(error), ok: false });
    }
  };
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button
        variant="tertiary"
        size="sm"
        icon={<ExternalLink aria-hidden="true" className="size-4" />}
        loading={state.busy}
        loadingLabel="Ouverture…"
        aria-label={`Ouvrir l'offre ${nameOf(a)} dans le navigateur`}
        onClick={() => void open()}
      >
        Ouvrir dans le navigateur
      </Button>
      <span aria-live="polite" className={state.ok ? "text-ink-muted" : "text-danger"}>
        {state.message}
      </span>
    </span>
  );
}

function Details({ a, offer }: { a: Application; offer: JobOffer | undefined }) {
  const facts = [a.location, a.contractType && CONTRACT_LABEL[a.contractType]].filter(Boolean);
  return (
    <details className="mt-1">
      <summary className={`w-fit cursor-pointer ${LINK}`}>
        Détails<span className="sr-only"> de la candidature {nameOf(a)}</span>
      </summary>
      <dl className="mt-2 grid max-w-prose gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
        {facts.length > 0 && (
          <>
            <dt className="text-ink-muted">Poste</dt>
            <dd>{facts.join(" · ")}</dd>
          </>
        )}
        <dt className="text-ink-muted">Offre</dt>
        <dd>
          {offer ? (
            <a href={offerHref(offer.id)} className={LINK}>
              {offer.title}
            </a>
          ) : (
            "Aucune offre liée"
          )}
        </dd>
        {a.offerUrl && (
          <>
            <dt className="text-ink-muted">Lien de l'offre</dt>
            {/* Adresse venue de l'utilisateur : affichée comme du texte ; ouverte seulement par Rust, après contrôle. */}
            <dd className="break-all">
              <span className="select-all">{a.offerUrl}</span>
              <OpenUrl a={a} />
            </dd>
          </>
        )}
        <dt className="text-ink-muted">CV envoyé</dt>
        <dd>
          {a.cvVersionId && a.cvId ? (
            <a href={versionHref(a.cvId, a.cvVersionId)} className={LINK}>
              {a.cvLabel}
            </a>
          ) : a.cvLabel ? (
            `${a.cvLabel} (version supprimée)`
          ) : (
            "Non indiqué"
          )}
        </dd>
        {a.nextAction && (
          <>
            <dt className="text-ink-muted">Prochaine action</dt>
            <dd className="break-words">{a.nextAction}</dd>
          </>
        )}
        <dt className="text-ink-muted">Historique</dt>
        <dd>
          <ol className="flex flex-col">
            {a.history.map((e, i) => (
              <li key={i}>
                {eventDay(e.at)} : {STATUS_LABEL[e.status]}
              </li>
            ))}
          </ol>
        </dd>
      </dl>
      {a.coverLetter && (
        <details className="mt-2">
          <summary className={`w-fit cursor-pointer text-sm ${LINK}`}>Lettre de motivation</summary>
          <p className="mt-2 border-l-2 border-rule pl-4 text-sm break-words whitespace-pre-wrap">{a.coverLetter}</p>
        </details>
      )}
      {a.notes && <p className="mt-2 text-sm break-words whitespace-pre-wrap">{a.notes}</p>}
    </details>
  );
}

function FiltersForm({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => onChange({ ...filters, [key]: value });
  const active = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  return (
    <search aria-label="Filtrer les candidatures" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto]">
      <TextField label="Entreprise" type="search" value={filters.company} onChange={(e) => set("company", e.currentTarget.value)} />
      <TextField label="Poste" type="search" value={filters.position} onChange={(e) => set("position", e.currentTarget.value)} />
      <SelectField label="Statut" value={filters.status} onChange={(e) => set("status", e.currentTarget.value as ApplicationStatus | "")}>
        <option value="">Tous</option>
        {APPLICATION_STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </SelectField>
      <TextField label="Envoyée à partir du" type="date" value={filters.from} onChange={(e) => set("from", e.currentTarget.value)} />
      <TextField label="Jusqu'au" type="date" value={filters.to} onChange={(e) => set("to", e.currentTarget.value)} />
      {active && (
        <Button variant="tertiary" size="sm" className="w-fit" onClick={() => onChange(NO_FILTERS)}>
          Effacer les filtres
        </Button>
      )}
    </search>
  );
}

/** Page « Candidatures » (§8) : vue tableau, filtres, création, modification, suppression. */
export function ApplicationsPage({ group = null }: { group?: Group | null } = {}) {
  const s = useEntries(API, { saved: "Candidature enregistrée.", deleted: "Candidature supprimée." });
  const { offers, versions } = useLinks();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [view, setView] = useState<View>(readView);
  const [moving, setMoving] = useState<string | null>(null);
  const [moved, setMoved] = useState<{ ok: boolean; text: string } | null>(null);
  const day = useMemo(() => today(), []);

  const chooseView = (v: View) => {
    setView(v);
    try {
      window.localStorage.setItem(VIEW_KEY, v);
    } catch (error) {
      console.error("Vue des candidatures non gardée", error);
    }
  };

  /** Déplacement d'une carte : seul le statut change ; il entre dans l'historique. */
  const move = async (a: Application, status: ApplicationStatus) => {
    if (moving || status === a.status) return;
    followFocus.current = a.id;
    setMoving(a.id);
    setMoved(null);
    try {
      await applications.update(a.id, withStatus(a, status));
      await s.reload();
      setMoved({ ok: true, text: `« ${nameOf(a)} » : statut ${STATUS_LABEL[status]}.` });
    } catch (error) {
      setMoved({ ok: false, text: `« ${nameOf(a)} » n'a pas changé de statut. ${userMessage(error)}` });
    } finally {
      setMoving(null);
    }
  };

  // La carte déplacée change de colonne : le focus la suit, sur sa liste « Statut », une fois réactivée.
  const followFocus = useRef<string | null>(null);
  useEffect(() => {
    if (!followFocus.current || moving) return;
    document.querySelector<HTMLElement>(`[data-focus="statut-${followFocus.current}"]`)?.focus();
    followFocus.current = null;
  });

  const header = (
    <PageHeader
      title="Candidatures"
      description="Où en est chaque candidature, ce qui a été envoyé et ce qu'il reste à faire. Tout reste sur cet ordinateur."
    />
  );
  if (s.load.kind !== "ready") {
    return (
      <>
        {header}
        <div aria-live="polite">
          {s.load.kind === "loading" && <p className="text-ink-muted">Chargement des candidatures…</p>}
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

  const all = s.load.items;
  const inScope = group ? inGroup(all, group, day) : all;
  const shown = applyFilters(inScope, filters);
  const callbacks: EditorCallbacks<Application> = { onDirtyChange: s.setDirty, onCancel: s.close, onSaved: (item) => void s.saved(item) };
  const editing = s.editing === null ? null : s.editing === "new" ? "new" : all.find((a) => a.id === s.editing) ?? null;
  const due = dueFollowUps(all, day);

  return (
    <>
      {header}
      {due.length > 0 && (
        <section aria-labelledby="a-relancer" className="mb-6 max-w-3xl rounded-md border border-warning/40 bg-warning-subtle p-4">
          <h2 id="a-relancer" className="font-semibold text-ink">
            À relancer : {due.length}
          </h2>
          <ul className="mt-2 flex flex-col gap-1">
            {due.map((a) => (
              <li key={a.id} className="break-words">
                <span className="font-semibold">{nameOf(a)}</span> — <FollowUp a={a} day={day} />
                {a.nextAction && <span className="text-ink-muted"> · {a.nextAction}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {/* Niveau 2 pour l'ordre des titres : formulaire et colonnes ont un titre de niveau 3. */}
      <h2 className="sr-only">Vos candidatures</h2>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {s.editing === null && (
            <Button variant="primary" data-focus={focusKey.add} icon={<Plus aria-hidden="true" className="size-4" />} onClick={() => s.open("new")}>
              Ajouter une candidature
            </Button>
          )}
          <div aria-live="polite" className="min-w-0">
            {s.notice && (
              <Notice tone={s.notice.ok ? "success" : "danger"} role={s.notice.ok ? "status" : "alert"}>
                {s.notice.text}
              </Notice>
            )}
          </div>
        </div>

        {editing && (
          <ApplicationEditor
            key={editing === "new" ? "new" : editing.id}
            initial={editing === "new" ? null : editing}
            offers={offers}
            versions={versions}
            {...callbacks}
          />
        )}

        {all.length === 0 ? (
          s.editing === null && (
            <EmptyState title="Aucune candidature pour l'instant.">
              Ajoutez une candidature dès que vous la préparez : vous pourrez suivre son statut, la date de relance et le CV envoyé.
            </EmptyState>
          )
        ) : (
          <>
            <FiltersForm filters={filters} onChange={setFilters} />
            <RadioGroup<View>
              legend="Vue"
              name="vue"
              options={[
                { value: "table", label: "Tableau" },
                { value: "board", label: "Kanban, par statut" },
              ]}
              value={view}
              onChange={chooseView}
            />
            <div aria-live="polite" className="empty:hidden">
              {moved && (
                <Notice tone={moved.ok ? "success" : "danger"} role={moved.ok ? "status" : "alert"}>
                  {moved.text}
                </Notice>
              )}
            </div>
            {group && (
              <Notice tone="info" variant="block">
                <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span>
                    Ouvert depuis le tableau de bord : seulement « {GROUP_LABEL[group]} » ({inScope.length} sur {all.length}).
                  </span>
                  <a href={hrefOf("candidatures")} className={`font-semibold ${LINK}`}>
                    Voir toutes les candidatures
                  </a>
                </span>
              </Notice>
            )}
            <p role="status" className="text-ink-muted">
              {shown.length === all.length
                ? `${all.length} candidature${all.length > 1 ? "s" : ""}.`
                : `${shown.length} candidature${shown.length > 1 ? "s" : ""} sur ${all.length}, d'après les filtres.`}
            </p>
            {shown.length > 0 && view === "board" && (
              <ApplicationsBoard
                items={shown}
                day={day}
                locked={s.editing !== null}
                moving={moving}
                onMove={(a, status) => void move(a, status)}
                onEdit={(a) => s.open(a.id)}
              />
            )}
            {shown.length > 0 && view === "table" && (
              <div className="@container">
                <table className="w-full border-collapse text-left">
                  <caption className="sr-only">Candidatures, de la plus récemment modifiée à la plus ancienne</caption>
                  <thead className="@max-2xl:hidden">
                    <tr className="border-b border-border-strong text-sm text-ink-muted">
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Candidature
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Statut
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Envoyée le
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Relance
                      </th>
                      <th scope="col" className="py-2 font-semibold">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((a) => (
                      <tr key={a.id} data-entry={a.id} className="border-b border-rule @max-2xl:block @max-2xl:py-3">
                        <th scope="row" className="py-3 pr-4 text-left align-top font-normal @max-2xl:block @max-2xl:py-1">
                          <span className="font-semibold text-ink">{a.position}</span>
                          <span className="block text-ink-muted">{a.company}</span>
                          <Details a={a} offer={offers.find((o) => o.id === a.offerId)} />
                        </th>
                        <Cell label="Statut">{STATUS_LABEL[a.status]}</Cell>
                        <Cell label="Envoyée le">{a.appliedOn ? dayLabel(a.appliedOn) : <span className="text-ink-muted">—</span>}</Cell>
                        <Cell label="Relance">
                          <FollowUp a={a} day={day} />
                        </Cell>
                        <td className="py-3 align-top @max-2xl:block @max-2xl:py-1">
                          {s.editing === null && (
                            <span className="flex flex-wrap gap-2">
                              <Button
                                variant="tertiary"
                                size="sm"
                                data-focus={focusKey.edit(a.id)}
                                icon={<Pencil aria-hidden="true" className="size-4" />}
                                aria-label={`Modifier la candidature ${nameOf(a)}`}
                                onClick={() => s.open(a.id)}
                              >
                                Modifier
                              </Button>
                              <Button
                                variant="danger-tertiary"
                                size="sm"
                                icon={<Trash2 aria-hidden="true" className="size-4" />}
                                aria-label={`Supprimer la candidature ${nameOf(a)}`}
                                onClick={() => s.askDelete(a)}
                              >
                                Supprimer
                              </Button>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {s.pendingDelete && (
        <DeleteDialog title="Supprimer cette candidature ?" onCancel={s.cancelDelete} onConfirm={() => void s.confirmDelete()} busy={s.deleting}>
          « {nameOf(s.pendingDelete)} », son historique, sa lettre et ses notes seront supprimés. L'offre et le CV envoyé ne changent pas. Cette action est définitive.
        </DeleteDialog>
      )}
    </>
  );
}
