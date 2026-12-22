import { ArrowDown, ArrowUp, Check, Copy, GripVertical, Plus, Redo2, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { cvHref, goTo, hrefOf, matchHref } from "../../app/routing";
import { useLeaveGuard } from "../../app/useRoute";
import {
  addEntry,
  applySectionOrder,
  moveEntry,
  moveEntryTo,
  moveSection,
  moveSectionTo,
  removeEntry,
  sameDraft,
  toDraft,
  toggleContact,
  toggleItem,
  updateSection,
  usedSources,
} from "../../core/cv/draft";
import {
  CONTACT_LABEL,
  fullName,
  profileTitleOf,
  resolveCv,
  SECTION_LABEL,
  SECTION_ROUTE,
  sourceIndex,
  sourceKey,
  sourcesFor,
  type CvDraft,
  type DraftSection,
  type Source,
} from "../../core/cv/resolve";
import type { ProfileData } from "../../core/profile/gaps";
import { canRedo, canUndo, createHistory, record, redo, undo } from "../../core/cv/history";
import { CAUTION_NOTICE, templateInfo } from "../../core/cv/templates";
import { exportStem } from "../../core/cv/exportName";
import { hasEmptyText, OWN_TEXT_MAX, profileTextsShown, setEntryTitle, setItemText, setOwnText, staleTexts } from "../../core/cv/ownTexts";
import { LANGUAGE_NAME, withLanguage } from "../../core/cv/language";
import { restoreVersion, suggestedLabel, versionDate } from "../../core/cv/versions";
import { userMessage } from "../../lib/errors";
import { CommandError, CONTACT_KINDS, CV_LANGUAGES, cvs, cvVersions, jobTargets, NativeUnavailableError, type AtsReport, type CvDocument, type CvRenderData, type CvVersion, type JobTarget, type OwnText } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { CheckboxField, RadioGroup, SelectField, TextField } from "../../ui/Field";
import { PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { PreviewPages, PreviewStatus, useCvPreview } from "../preview/CvPreview";
import { buildReport } from "../../core/ats/report";
import { thisMonth } from "../../core/import/dates";
import { CvExport } from "../preview/CvChecks";
import { useOfferCheck } from "../preview/useOfferCheck";
import { loadProfileData } from "../profile/profileData";
import { CV_TITLE_MAX } from "./CvListPage";
import { CvVersions } from "./CvVersions";
import { LayoutSettings } from "./LayoutSettings";
import { TemplatePicker } from "./TemplatePicker";
import { OwnTextEditor } from "./OwnTextEditor";
import { useCvAutosave, type SaveStatus } from "./useCvAutosave";
import { useDragReorder } from "./useDragReorder";

/** Props du glisser-déposer pour un élément de liste (voir `useDragReorder`). */
interface DragProps {
  handle: { draggable: boolean; onDragStart: (e: DragEvent<HTMLElement>) => void; onDragEnd: () => void };
  target: {
    onDragOver: (e: DragEvent<HTMLElement>) => void;
    onDragLeave: (e: DragEvent<HTMLElement>) => void;
    onDrop: (e: DragEvent<HTMLElement>) => void;
  };
  indicator: "before" | "after" | null;
  dragged: boolean;
}

/** Poignée de glissement : réservée à la souris, les boutons Monter / Descendre servent au clavier. */
function DragHandle({ drag, label }: { drag: DragProps; label: string }) {
  return (
    <span
      {...drag.handle}
      aria-hidden="true"
      title={`Glisser pour déplacer ${label}`}
      className="flex cursor-grab items-center self-stretch rounded px-0.5 text-ink-muted hover:bg-sunken hover:text-ink active:cursor-grabbing"
    >
      <GripVertical className="pointer-events-none size-4" />
    </span>
  );
}

const DROP_MARK = { before: "shadow-[0_-3px_0_0_var(--color-accent)]", after: "shadow-[0_3px_0_0_var(--color-accent)]" } as const;

const SECTION_TITLE_MAX = 80;

type Load =
  | { kind: "loading" }
  | { kind: "ready"; saved: CvDraft; offer: CvDocument["offer"]; data: ProfileData; targets: JobTarget[]; version: VersionLoad }
  | { kind: "not-found" }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

/** Version demandée par l'adresse (lien d'une candidature) : affichée d'emblée, ou signalée si elle n'existe plus. */
type VersionLoad = { kind: "none" } | { kind: "found"; version: CvVersion } | { kind: "missing" };

async function loadVersion(cvId: string, versionId: string | null): Promise<VersionLoad> {
  if (versionId === null) return { kind: "none" };
  try {
    const version = await cvVersions.get(versionId);
    return version.cvId === cvId ? { kind: "found", version } : { kind: "missing" };
  } catch (error) {
    if (error instanceof CommandError && error.payload.kind === "not_found") return { kind: "missing" };
    throw error;
  }
}

async function load(id: string, versionId: string | null): Promise<Load> {
  try {
    const [cv, data, targets, version] = await Promise.all([cvs.get(id), loadProfileData(), jobTargets.list(), loadVersion(id, versionId)]);
    return { kind: "ready", saved: toDraft(cv), offer: cv.offer, data, targets, version };
  } catch (error) {
    if (error instanceof NativeUnavailableError) return { kind: "unavailable" };
    if (error instanceof CommandError && error.payload.kind === "not_found") return { kind: "not-found" };
    return { kind: "error", message: userMessage(error) };
  }
}

const LINK = "text-accent underline underline-offset-2";

/** Écran d'un CV : rubriques, entrées et coordonnées choisies dans le profil, avec l'aperçu. */
export function CvEditorPage({ id, versionId = null }: { id: string; versionId?: string | null }) {
  const [state, setState] = useState<Load>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    void load(id, versionId).then((s) => {
      if (!cancelled) setState(s);
    });
    return () => {
      cancelled = true;
    };
  }, [id, versionId]);

  const back = (
    <a href={hrefOf("cv")} className={LINK}>
      Tous mes CV
    </a>
  );

  switch (state.kind) {
    case "loading":
      return (
        <>
          <PageHeader title="CV" actions={back} />
          <p className="mt-6 text-ink-muted">Chargement…</p>
        </>
      );
    case "unavailable":
      return (
        <>
          <PageHeader title="CV" actions={back} />
          <DesktopOnly />
        </>
      );
    case "not-found":
      return (
        <>
          <PageHeader title="CV introuvable" description="Ce CV n'existe plus : il a peut-être été supprimé." actions={back} />
        </>
      );
    case "error":
      return (
        <>
          <PageHeader title="CV" actions={back} />
          <Notice tone="danger" variant="block" className="mt-6">
            {state.message}
          </Notice>
        </>
      );
    case "ready":
      return (
<Editor id={id} initial={state.saved} offer={state.offer} data={state.data} targets={state.targets} version={state.version} back={back} />
      );
  }
}

function Editor({
  id,
  initial,
  offer,
  data,
  targets,
  version,
  back,
}: {
  id: string;
  initial: CvDraft;
  offer: CvDocument["offer"];
  data: ProfileData;
  targets: JobTarget[];
  version: VersionLoad;
  back: ReactNode;
}) {
  const [history, setHistory] = useState(() => createHistory(initial));
  const draft = history.present;
  const [announce, setAnnounce] = useState("");
  const headings = useRef(new Map<string, HTMLElement>());

  /** Toute modification passe par l'historique ; `key` regroupe les frappes d'un même champ. */
  const update = (change: (d: CvDraft) => CvDraft, key?: string) => setHistory((h) => record(h, change(h.present), sameDraft, key));

  const titleError = draft.title.trim() === "" ? "Donnez un titre à ce CV." : null;
  const emptySectionTitle = draft.sections.some((s) => s.included && s.title.trim() === "");
  const valid = titleError === null && !emptySectionTitle && !hasEmptyText(draft);
  const stale = staleTexts(draft, data);

  const autosave = useCvAutosave(id, initial, draft, valid);
  useLeaveGuard(autosave.unsafe);

  const index = useMemo(() => sourceIndex(data), [data]);
  const used = usedSources(draft);
  const name = fullName(data.profile);
  const render = useMemo(() => resolveCv(draft, data), [draft, data]);
  // Une version affichée remplace l'aperçu du CV en cours : contenu figé, rendu tel quel.
  const [viewing, setViewing] = useState<CvVersion | null>(version.kind === "found" ? version.version : null);
  const shown = viewing ? viewing.render : name ? render : null;
  const preview = useCvPreview(shown);
  const offers = useOfferCheck(offer?.id ?? null);
  // Dernier contrôle affiché : enregistré avec la version s'il porte bien sur ce contenu (il tient alors compte du PDF relu).
  const checked = useRef<{ data: CvRenderData; report: AtsReport } | null>(null);
  const onReport = useCallback((data: CvRenderData, report: AtsReport) => {
    checked.current = { data, report };
  }, []);
  const reportNow = () =>
    checked.current?.data === render ? checked.current.report : buildReport({ draft, render, profile: data, review: offers.review, now: thisMonth() });
  const currentSide = useMemo(() => (name ? { state: draft, render } : null), [name, draft, render]);
  const [restored, setRestored] = useState<{ message: string; draft: CvDraft } | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const sections = useDragReorder("rubriques", (from, to) => {
    update((d) => moveSectionTo(d, from, to));
    setAnnounce(`Rubrique « ${SECTION_LABEL[draft.sections[from]?.kind ?? "summary"]} » déplacée en position ${to + 1}.`);
  });

  const focusHeading = (key: string) => window.setTimeout(() => headings.current.get(key)?.focus(), 0);

  const doUndo = () => {
    if (!canUndo(history)) return;
    setHistory(undo);
    setAnnounce("Modification annulée.");
  };
  const doRedo = () => {
    if (!canRedo(history)) return;
    setHistory(redo);
    setAnnounce("Modification rétablie.");
  };
  const shortcuts = useRef({ doUndo, doRedo });
  useEffect(() => {
    shortcuts.current = { doUndo, doRedo };
  });
  useEffect(() => {
    // Ctrl+Z / Ctrl+Y (ou Ctrl+Maj+Z) : l'historique du CV remplace celui des champs, regroupé par saisie.
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector("[role=dialog], [role=alertdialog]")) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) shortcuts.current.doUndo();
      else if (key === "y" || (key === "z" && e.shiftKey)) shortcuts.current.doRedo();
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function add(kind: DraftSection["kind"], source: Source) {
    update((d) => addEntry(d, kind, source));
    setAnnounce(`« ${source.label} » ajouté au CV.`);
    focusHeading(`${kind}:sur-le-cv`);
  }

  function remove(kind: DraftSection["kind"], i: number, label: string) {
    update((d) => removeEntry(d, kind, i));
    setAnnounce(`« ${label} » retiré du CV. Ctrl+Z pour annuler.`);
    focusHeading(`${kind}:sur-le-cv`);
  }

  function onRestore(version: CvVersion) {
    const r = restoreVersion(version.state, index, new Set(targets.map((t) => t.id)));
    update(() => r.draft);
    setViewing(null);
    const lost = [
      r.dropped > 0 ? `${r.dropped} élément${r.dropped > 1 ? "s" : ""} supprimé${r.dropped > 1 ? "s" : ""} du profil depuis n'${r.dropped > 1 ? "ont" : "a"} pas été repris` : "",
      r.targetDropped ? "l'objectif visé n'existe plus" : "",
    ].filter(Boolean);
    const message = `Version « ${version.label} » restaurée : sélection, ordre et mise en page. Le texte est celui du profil actuel, sauf les textes propres à ce CV.${lost.length ? ` Attention : ${lost.join(" ; ")}.` : ""} Annuler (Ctrl+Z) revient à l'état précédent.`;
    setRestored({ message, draft: r.draft });
    setAnnounce(message);
  }

  async function onDuplicate() {
    if (duplicating) return;
    setDuplicating(true);
    setDuplicateError(null);
    try {
      const copy = await cvs.duplicate(id);
      goTo(cvHref(copy.id));
    } catch (error) {
      setDuplicateError(userMessage(error));
      setDuplicating(false);
    }
  }

  const target = targets.find((t) => t.id === draft.targetId);
  const model = templateInfo(draft.template);
  const order = model.recommendedOrder;
  const orderDiffers = order !== null && draft.sections.some((s, i) => s.kind !== order[i]);

  return (
    <>
      <PageHeader
        title={autosave.saved.title}
        description={
          <>
            Choisissez ce qui figure sur ce CV, dans quel ordre et avec quelle mise en page. Le contenu vient de votre profil&nbsp;:
            corrigez-le{" "}
            <a href={hrefOf("profil")} className={LINK}>
              dans le profil
            </a>
            , ce CV suivra. Un texte adapté ici ne vaut que pour ce CV. Chaque modification est enregistrée automatiquement.
          </>
        }
        actions={
          <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<Copy aria-hidden="true" className="size-4" />}
              loading={duplicating}
              loadingLabel="Duplication…"
              disabled={autosave.status.kind !== "saved"}
              title={autosave.status.kind !== "saved" ? "Disponible dès que les modifications sont enregistrées" : undefined}
              onClick={() => void onDuplicate()}
            >
              Dupliquer ce CV
            </Button>
            {back}
          </div>
        }
      />
      {duplicateError && (
        <Notice tone="danger" role="alert" className="mt-3">
          {duplicateError}
        </Notice>
      )}
      <p role="status" className="sr-only">
        {announce}
      </p>

      <div className="@container mt-6">
        <div className="grid gap-8 @4xl:grid-cols-[minmax(24rem,1fr)_minmax(20rem,1fr)]">
          <div className="flex min-w-0 flex-col gap-8">
            <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule bg-paper px-1 py-2">
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Undo2 aria-hidden="true" className="size-4" />}
                  aria-keyshortcuts="Control+Z"
                  title="Annuler (Ctrl+Z)"
                  disabled={!canUndo(history)}
                  onClick={doUndo}
                >
                  Annuler
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Redo2 aria-hidden="true" className="size-4" />}
                  aria-keyshortcuts="Control+Y"
                  title="Rétablir (Ctrl+Y)"
                  disabled={!canRedo(history)}
                  onClick={doRedo}
                >
                  Rétablir
                </Button>
              </div>
              <SaveIndicator status={autosave.status} onRetry={autosave.retry} />
              {restored && restored.draft === draft && (
                <Notice tone="info" className="basis-full">
                  {restored.message}
                </Notice>
              )}
            </div>

            {offer && (
              <p className="text-ink-muted">
                CV préparé pour l'offre{" "}
                <a href={matchHref(offer.id)} className={LINK}>
                  {offer.title}
                </a>
                .
              </p>
            )}
            {stale.length > 0 && (
              <Notice tone="warning" variant="block">
                Votre profil a changé depuis que vous avez écrit certains textes de ce CV : {stale.join(", ")}. Ce CV garde vos textes ; vérifiez-les ci-dessous.
              </Notice>
            )}

            <Section id="cv-infos" title="Informations générales">
              <div className="flex flex-col gap-4">
                <TextField
                  label="Titre du CV"
                  hint="Pour vous y retrouver ; il n'apparaît pas sur le CV."
                  value={draft.title}
                  onChange={(e) => {
                    const title = e.currentTarget.value;
                    update((d) => ({ ...d, title }), "titre");
                  }}
                  maxLength={CV_TITLE_MAX}
                  required
                  error={titleError}
                />
                <SelectField
                  label="Objectif visé"
                  optional
                  value={draft.targetId ?? ""}
                  onChange={(e) => {
                    const targetId = e.currentTarget.value || null;
                    update((d) => ({ ...d, targetId }));
                  }}
                >
                  <option value="">Aucun</option>
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                  {draft.targetId && !target && <option value={draft.targetId}>Objectif supprimé</option>}
                </SelectField>
              </div>
            </Section>

            <Section id="cv-intitule" title="Intitulé sous votre nom" description="Le métier ou le poste annoncé en tête du CV. Restez fidèle à votre parcours : une offre ne change pas un titre obtenu.">
              <OwnTextEditor
                label="Intitulé"
                profileText={data.profile.headline}
                own={draft.texts.headline}
                maxLength={OWN_TEXT_MAX.headline}
                onChange={(own, typing) => update((d) => setOwnText(d, "headline", own), typing ? "intitule" : undefined)}
              />
            </Section>

            <CvVersions
              cvId={id}
              render={name ? render : null}
              report={reportNow}
              current={currentSide}
              saved={autosave.status.kind === "saved"}
              suggestion={suggestedLabel(target?.title)}
              viewingId={viewing?.id ?? null}
              onView={(v) => {
                setViewing(v);
                setAnnounce(v ? `Aperçu de la version « ${v.label} ».` : "Aperçu du CV en cours.");
              }}
              onRestore={onRestore}
              announce={setAnnounce}
            />

            <Section
              id="cv-modele"
              title="Mise en page"
              description={"Le modèle et les réglages ne changent que la présentation\u00a0: le contenu et l'ordre des rubriques restent les vôtres."}
            >
              <div className="flex flex-col gap-6">
                <div className="flex flex-col gap-3">
                  <RadioGroup
                    legend="Langue du CV"
                    name="langue"
                    hint="Elle change les titres de rubrique par défaut, les mois, « aujourd'hui » et les statuts. Vos textes ne sont pas traduits : écrivez-les pour ce CV."
                    options={CV_LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_NAME[l] }))}
                    value={draft.language}
                    onChange={(language) => {
                      update((d) => withLanguage(d, language));
                      setAnnounce(`CV en ${LANGUAGE_NAME[language].toLowerCase()} ; l'aperçu est mis à jour.`);
                    }}
                  />
                  {draft.language === "en" && <ProfileTextsNotice counts={profileTextsShown(draft, data)} />}
                </div>
                <div className="flex flex-col gap-3">
                  <TemplatePicker
                    name="modele"
                    value={draft.template}
                    onChange={(template) => {
                      update((d) => ({ ...d, template }));
                      setAnnounce(`Modèle « ${templateInfo(template).name} » choisi ; l'aperçu est mis à jour.`);
                    }}
                  />
                  {model.atsLevel === "caution" && (
                    <Notice tone="warning" variant="block">
                      {CAUTION_NOTICE}
                    </Notice>
                  )}
                  {order && orderDiffers && (
                    <div className="flex flex-col items-start gap-2 border-l-2 border-accent pl-3">
                      <p className="text-sm text-ink">
                        Ordre conseillé pour ce modèle : {order.map((k) => SECTION_LABEL[k]).join(", ")}.
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          update((d) => applySectionOrder(d, order));
                          setAnnounce("Rubriques rangées dans l'ordre conseillé.");
                        }}
                      >
                        Ranger les rubriques dans cet ordre
                      </Button>
                    </div>
                  )}
                </div>
                <LayoutSettings layout={draft.layout} onChange={(patch) => update((d) => ({ ...d, layout: { ...d.layout, ...patch } }))} />
              </div>
            </Section>

            <Section
              id="cv-coordonnees"
              title="Coordonnées affichées"
              description="N'affichez que ce qui est utile au recruteur. Une coordonnée vide se complète dans Identité."
            >
              <div className="grid gap-x-6 sm:grid-cols-2">
                {CONTACT_KINDS.map((kind) => {
                  const value = data.profile.contacts[kind];
                  return (
                    <CheckboxField
                      key={kind}
                      label={CONTACT_LABEL[kind]}
                      hint={value ?? "Non renseigné dans votre profil"}
                      checked={draft.contacts.includes(kind)}
                      onChange={() => update((d) => toggleContact(d, kind))}
                    />
                  );
                })}
              </div>
            </Section>

            <Section
              id="cv-rubriques"
              title="Rubriques"
              description="Cochez les rubriques à afficher. Leur ordre ici est celui du CV : glissez-les par la poignée ou utilisez Monter et Descendre."
            >
              <ol aria-label="Rubriques du CV" className="flex flex-col">
                {draft.sections.map((section, i) => (
                  <SectionEditor
                    key={section.kind}
                    section={section}
                    position={i}
                    count={draft.sections.length}
                    data={data}
                    index={index}
                    used={used}
                    drag={{ handle: sections.handle(i), target: sections.target(i), indicator: sections.indicator(i), dragged: sections.isDragged(i) }}
                    headingRef={(key, el) => {
                      if (el) headings.current.set(key, el);
                      else headings.current.delete(key);
                    }}
                    onMove={(delta) => update((d) => moveSection(d, i, delta))}
                    onUpdate={(patch) => update((d) => updateSection(d, section.kind, patch), patch.title === undefined ? undefined : `rubrique:${section.kind}`)}
                    onMoveEntry={(entry, delta) => update((d) => moveEntry(d, section.kind, entry, delta))}
                    onMoveEntryTo={(from, to) => {
                      update((d) => moveEntryTo(d, section.kind, from, to));
                      setAnnounce(`Entrée déplacée en position ${to + 1}.`);
                    }}
                    onRemoveEntry={(entry, label) => remove(section.kind, entry, label)}
                    onToggleItem={(entry, item) => update((d) => toggleItem(d, section.kind, entry, item))}
                    onAdd={(source) => add(section.kind, source)}
                    summary={draft.texts.summary}
                    onSummary={(own, typing) => update((d) => setOwnText(d, "summary", own), typing ? "presentation" : undefined)}
                    onItemText={(entry, item, own, typing) =>
                      update((d) => setItemText(d, section.kind, entry, item, own), typing ? `texte:${item}` : undefined)
                    }
                    showTitles={draft.language === "en"}
                    onTitleText={(entry, own, typing) =>
                      update((d) => setEntryTitle(d, section.kind, entry, own), typing ? `intitule:${section.kind}:${entry}` : undefined)
                    }
                  />
                ))}
              </ol>
            </Section>
          </div>

          <section aria-labelledby="cv-apercu-titre" className="min-w-0">
            <div className="flex flex-col gap-4 @4xl:sticky @4xl:top-0 @4xl:max-h-dvh @4xl:overflow-y-auto @4xl:pb-4">
              <h2 id="cv-apercu-titre" className="font-serif text-xl font-semibold text-ink">
                Aperçu
              </h2>
              {version.kind === "missing" && !viewing && (
                <Notice tone="warning" variant="block">
                  La version demandée n'existe plus : elle a été supprimée. L'aperçu montre le CV en cours.
                </Notice>
              )}
              {shown ? (
                <>
                  {viewing && (
                    <Notice tone="info" variant="block">
                      <span className="flex flex-col items-start gap-2">
                        <span>
                          Version « {viewing.label} » du {versionDate(viewing.createdAt)} : contenu figé, tel qu'il a été enregistré. Les exports et la
                          relecture portent sur cette version.
                        </span>
                        <Button size="sm" variant="secondary" onClick={() => setViewing(null)}>
                          Revenir au CV en cours
                        </Button>
                      </span>
                    </Notice>
                  )}
                  {preview.kind === "unavailable" ? <DesktopOnly /> : <PreviewStatus state={preview} />}
                  <CvExport
                    key={viewing?.id ?? "cv"}
                    data={shown}
                    draft={viewing ? viewing.state : draft}
                    ready={preview.kind === "ready"}
                    issues={preview.kind === "ready" ? preview.preview.issues : []}
                    pageCount={preview.kind === "ready" ? preview.preview.stats.pageCount : null}
                    fileStem={exportStem(shown.person.name, viewing ? viewing.state.title : draft.title, viewing?.label)}
                    editable={!viewing}
                    profile={data}
                    offers={offers}
                    frozen={viewing?.report ?? null}
                    onReport={onReport}
                  >
                    <PreviewPages state={preview} />
                  </CvExport>
                </>
              ) : (
                <Notice tone="info" variant="block">
                  Votre nom n'est pas renseigné : il est nécessaire à l'en-tête du CV.{" "}
                  <a href={hrefOf("profil")} className={LINK}>
                    Indiquez-le dans Identité
                  </a>
                  .
                </Notice>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

const TIME = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** État de l'enregistrement automatique, toujours visible au-dessus du formulaire. */
function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  switch (status.kind) {
    case "saved":
      return (
        <p className="flex items-center gap-1.5 text-sm text-ink-muted">
          <Check aria-hidden="true" className="size-4 text-success" />
          {status.at ? `Enregistré à ${TIME.format(status.at)}` : "Tout est enregistré"}
        </p>
      );
    case "pending":
      return <p className="text-sm text-ink-muted">Enregistrement…</p>;
    case "invalid":
      return (
        <p role="alert" className="text-sm font-semibold text-danger">
          Non enregistré : corrigez les champs signalés.
        </p>
      );
    case "error":
      return (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger">
          <span className="font-semibold">Non enregistré : {status.message}</span>
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Réessayer
          </Button>
        </div>
      );
  }
}

/** Bouton de déplacement : reste focalisable en bout de liste (le focus n'est jamais perdu). */
function MoveButton({ direction, label, atEnd, onClick }: { direction: "up" | "down"; label: string; atEnd: boolean; onClick: () => void }) {
  const Icon = direction === "up" ? ArrowUp : ArrowDown;
  return (
    <Button
      size="sm"
      variant="secondary"
      aria-label={label}
      aria-disabled={atEnd || undefined}
      onClick={() => {
        if (!atEnd) onClick();
      }}
      icon={<Icon aria-hidden="true" className="size-4" />}
      className="aria-disabled:cursor-not-allowed aria-disabled:opacity-55"
    >
      {direction === "up" ? "Monter" : "Descendre"}
    </Button>
  );
}

/** CV en anglais : ce qui est encore le texte du profil, donc à écrire pour ce CV (L29). */
function ProfileTextsNotice({ counts }: { counts: { headline: boolean; summary: boolean; titles: number; items: number } }) {
  const parts = [
    counts.headline && "l'intitulé sous votre nom",
    counts.summary && "la présentation",
    counts.titles > 0 && (counts.titles > 1 ? `${counts.titles} intitulés d'entrées` : "1 intitulé d'entrée"),
    counts.items > 0 && (counts.items > 1 ? `${counts.items} missions ou réalisations` : "1 mission ou réalisation"),
  ].filter((p): p is string => typeof p === "string");
  if (parts.length === 0)
    return (
      <Notice tone="success" variant="block">
        Tous les textes affichés sur ce CV sont écrits pour lui.
      </Notice>
    );
  return (
    <Notice tone="info" variant="block">
      Textes encore repris du profil, donc dans sa langue : {parts.join(", ")}. Utilisez « Adapter pour ce CV » pour les écrire en anglais ; votre profil n'est pas modifié.
    </Notice>
  );
}

function SectionEditor({
  section,
  position,
  count,
  data,
  index,
  used,
  drag,
  headingRef,
  onMove,
  onUpdate,
  onMoveEntry,
  onMoveEntryTo,
  onRemoveEntry,
  onToggleItem,
  onAdd,
  summary,
  onSummary,
  onItemText,
  showTitles,
  onTitleText,
}: {
  section: DraftSection;
  position: number;
  count: number;
  data: ProfileData;
  index: Map<string, Source>;
  used: Set<string>;
  drag: DragProps;
  headingRef: (key: string, el: HTMLElement | null) => void;
  onMove: (delta: number) => void;
  onUpdate: (patch: Partial<Pick<DraftSection, "title" | "included" | "pageBreakBefore">>) => void;
  onMoveEntry: (entry: number, delta: number) => void;
  onMoveEntryTo: (from: number, to: number) => void;
  onRemoveEntry: (entry: number, label: string) => void;
  onToggleItem: (entry: number, item: string) => void;
  onAdd: (source: Source) => void;
  /** Présentation propre à ce CV. */
  summary: OwnText | null;
  onSummary: (own: OwnText | null, typing: boolean) => void;
  onItemText: (entry: number, item: string, own: OwnText | null, typing: boolean) => void;
  /** Intitulés propres proposés pour chaque entrée (CV en anglais, ou déjà adaptés). */
  showTitles: boolean;
  onTitleText: (entry: number, own: OwnText | null, typing: boolean) => void;
}) {
  const label = SECTION_LABEL[section.kind];
  const headingId = `rubrique-${section.kind}`;
  const route = hrefOf(SECTION_ROUTE[section.kind]);
  const all = sourcesFor(section.kind, data);
  const available = all.filter((s) => !used.has(sourceKey(s.type, s.id)));
  const entriesDrag = useDragReorder(`entrees:${section.kind}`, onMoveEntryTo);

  return (
    <li
      aria-labelledby={headingId}
      {...drag.target}
      className={`flex flex-col gap-3 border-t border-rule py-4 first:border-t-0 first:pt-0 ${drag.indicator ? DROP_MARK[drag.indicator] : ""} ${drag.dragged ? "opacity-50" : ""}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <DragHandle drag={drag} label={`la rubrique ${label}`} />
          <h3 id={headingId} className="text-lg font-semibold text-ink">
            {label}
            {!section.included && <span className="font-normal text-ink-muted"> (non affichée)</span>}
          </h3>
        </div>
        <div className="flex gap-2">
          <MoveButton direction="up" label={`Monter la rubrique ${label}`} atEnd={position === 0} onClick={() => onMove(-1)} />
          <MoveButton direction="down" label={`Descendre la rubrique ${label}`} atEnd={position === count - 1} onClick={() => onMove(1)} />
        </div>
      </div>

      <CheckboxField
        label={`Afficher la rubrique ${label} sur ce CV`}
        checked={section.included}
        onChange={(e) => onUpdate({ included: e.currentTarget.checked })}
      />

      {section.included && (
        <>
          <TextField
            label="Titre sur le CV"
            value={section.title}
            onChange={(e) => onUpdate({ title: e.currentTarget.value })}
            maxLength={SECTION_TITLE_MAX}
            required
            error={section.title.trim() === "" ? "Donnez un titre à cette rubrique." : null}
          />
          <CheckboxField
            label="Commencer cette rubrique sur une nouvelle page"
            hint={position === 0 ? "Sans effet sur la première rubrique." : "Utile pour éviter qu'une rubrique soit coupée entre deux pages."}
            checked={section.pageBreakBefore}
            onChange={(e) => onUpdate({ pageBreakBefore: e.currentTarget.checked })}
          />

          {section.kind === "summary" ? (
            <div className="flex flex-col gap-2">
              {!data.profile.careerSummary && !summary && (
                <Notice tone="info">Votre présentation est vide : rien ne s'affichera. Rédigez-la dans Identité pour tous vos CV, ou ici pour celui-ci seulement.</Notice>
              )}
              <OwnTextEditor
                label="Présentation"
                profileText={data.profile.careerSummary}
                own={summary}
                maxLength={OWN_TEXT_MAX.summary}
                multiline
                onChange={onSummary}
              />
              <a href={route} className={`${LINK} self-start text-sm`}>
                {data.profile.careerSummary ? "Modifier la présentation dans Identité" : "Rédiger la présentation dans Identité"}
              </a>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <h4
                  ref={(el) => headingRef(`${section.kind}:sur-le-cv`, el)}
                  tabIndex={-1}
                  className="text-sm font-semibold text-ink focus:outline-none"
                >
                  Sur ce CV ({section.entries.length})
                </h4>
                {section.entries.length === 0 ? (
                  <p className="text-sm text-ink-muted">Aucune entrée choisie : la rubrique ne s'affichera pas.</p>
                ) : (
                  <ol aria-label={`${label} sur ce CV`} className="flex flex-col divide-y divide-rule border-y border-rule">
                    {section.entries.map((entry, i) => {
                      const source = index.get(sourceKey(entry.sourceType, entry.sourceId));
                      const name = source?.label ?? "Entrée supprimée du profil";
                      const items = source?.items ?? [];
                      const shown = items.filter((it) => !entry.hiddenItems.includes(it.id)).length;
                      return (
                        <li
                          key={sourceKey(entry.sourceType, entry.sourceId)}
                          {...entriesDrag.target(i)}
                          className={`flex flex-col gap-2 py-2 ${(() => {
                            const mark = entriesDrag.indicator(i);
                            return mark ? DROP_MARK[mark] : "";
                          })()} ${entriesDrag.isDragged(i) ? "opacity-50" : ""}`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex min-w-0 gap-1.5">
                              <DragHandle
                                drag={{ handle: entriesDrag.handle(i), target: entriesDrag.target(i), indicator: null, dragged: false }}
                                label={name}
                              />
                              <div className="min-w-0">
                                <p className="font-semibold text-ink">{name}</p>
                                {source?.detail && <p className="text-sm text-ink-muted">{source.detail}</p>}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              <MoveButton direction="up" label={`Monter ${name}`} atEnd={i === 0} onClick={() => onMoveEntry(i, -1)} />
                              <MoveButton
                                direction="down"
                                label={`Descendre ${name}`}
                                atEnd={i === section.entries.length - 1}
                                onClick={() => onMoveEntry(i, 1)}
                              />
                              <Button
                                size="sm"
                                variant="tertiary"
                                aria-label={`Retirer ${name} du CV`}
                                icon={<X aria-hidden="true" className="size-4" />}
                                onClick={() => onRemoveEntry(i, name)}
                              >
                                Retirer
                              </Button>
                            </div>
                          </div>
                          {(() => {
                            const profileTitle = profileTitleOf(entry, data);
                            if (profileTitle === null || !(showTitles || entry.titleText)) return null;
                            return (
                              <div className="pl-6">
                                <OwnTextEditor
                                  label={`Intitulé (${name})`}
                                  profileText={profileTitle}
                                  own={entry.titleText}
                                  maxLength={OWN_TEXT_MAX.title}
                                  showProfileText={false}
                                  onChange={(own, typing) => onTitleText(i, own, typing)}
                                />
                              </div>
                            );
                          })()}
                          {items.length > 0 && (
                            <details className="rounded-md bg-sunken px-3 py-2">
                              <summary className="cursor-pointer text-sm font-semibold text-ink">
                                Éléments affichés : {shown} sur {items.length}
                                {entry.itemTexts.length > 0 && ` · ${entry.itemTexts.length} ${entry.itemTexts.length > 1 ? "textes propres" : "texte propre"} à ce CV`}
                              </summary>
                              <div className="mt-2 flex flex-col">
                                {items.map((it) => {
                                  const on = !entry.hiddenItems.includes(it.id);
                                  return (
                                    <div key={it.id} className="flex flex-col gap-1 pb-2">
                                      <CheckboxField label={it.text} checked={on} onChange={() => onToggleItem(i, it.id)} />
                                      {on && (
                                        <div className="pl-6">
                                          <OwnTextEditor
                                            label={it.text}
                                            profileText={it.text}
                                            own={entry.itemTexts.find((t) => t.itemId === it.id) ?? null}
                                            maxLength={OWN_TEXT_MAX.item}
                                            multiline
                                            showProfileText={false}
                                            onChange={(own, typing) => onItemText(i, it.id, own, typing)}
                                          />
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </details>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <h4 className="text-sm font-semibold text-ink">À ajouter depuis le profil ({available.length})</h4>
                {all.length === 0 ? (
                  <p className="text-sm text-ink-muted">
                    Rien dans cette rubrique du profil.{" "}
                    <a href={route} className={LINK}>
                      Ajouter dans {label}
                    </a>
                  </p>
                ) : available.length === 0 ? (
                  <p className="text-sm text-ink-muted">Tout ce que contient le profil pour cette rubrique est déjà sur le CV.</p>
                ) : (
                  <ul aria-label={`${label} à ajouter`} className="flex flex-col divide-y divide-rule">
                    {available.map((s) => (
                      <li key={sourceKey(s.type, s.id)} className="flex items-start justify-between gap-2 py-1.5">
                        <div className="min-w-0">
                          <p className="text-ink">{s.label}</p>
                          {s.detail && <p className="text-sm text-ink-muted">{s.detail}</p>}
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Ajouter ${s.label} au CV`}
                          icon={<Plus aria-hidden="true" className="size-4" />}
                          onClick={() => onAdd(s)}
                        >
                          Ajouter
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </>
      )}
    </li>
  );
}
