import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { hrefOf } from "../../app/routing";
import { useLeaveGuard } from "../../app/useRoute";
import {
  addEntry,
  applySectionOrder,
  moveEntry,
  moveSection,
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
import { CAUTION_NOTICE, templateInfo } from "../../core/cv/templates";
import { userMessage } from "../../lib/errors";
import { CommandError, CONTACT_KINDS, cvs, jobTargets, NativeUnavailableError, type JobTarget } from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { CheckboxField, SelectField, TextField } from "../../ui/Field";
import { PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { ExportButtons, PreviewPages, PreviewStatus, useCvPreview } from "../preview/CvPreview";
import { loadProfileData } from "../profile/profileData";
import { CV_TITLE_MAX } from "./CvListPage";
import { TemplatePicker } from "./TemplatePicker";

const SECTION_TITLE_MAX = 80;

type Load =
  | { kind: "loading" }
  | { kind: "ready"; saved: CvDraft; data: ProfileData; targets: JobTarget[] }
  | { kind: "not-found" }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

async function load(id: string): Promise<Load> {
  try {
    const [cv, data, targets] = await Promise.all([cvs.get(id), loadProfileData(), jobTargets.list()]);
    return { kind: "ready", saved: toDraft(cv), data, targets };
  } catch (error) {
    if (error instanceof NativeUnavailableError) return { kind: "unavailable" };
    if (error instanceof CommandError && error.payload.kind === "not_found") return { kind: "not-found" };
    return { kind: "error", message: userMessage(error) };
  }
}

const LINK = "text-accent underline underline-offset-2";

/** Écran d'un CV : rubriques, entrées et coordonnées choisies dans le profil, avec l'aperçu. */
export function CvEditorPage({ id }: { id: string }) {
  const [state, setState] = useState<Load>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    void load(id).then((s) => {
      if (!cancelled) setState(s);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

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
        <Editor
          id={id}
          saved={state.saved}
          data={state.data}
          targets={state.targets}
          back={back}
          onSaved={(saved) => setState({ ...state, saved })}
        />
      );
  }
}

function Editor({
  id,
  saved,
  data,
  targets,
  back,
  onSaved,
}: {
  id: string;
  saved: CvDraft;
  data: ProfileData;
  targets: JobTarget[];
  back: ReactNode;
  onSaved: (saved: CvDraft) => void;
}) {
  const [draft, setDraft] = useState<CvDraft>(saved);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const headings = useRef(new Map<string, HTMLElement>());

  const dirty = !sameDraft(draft, saved);
  useLeaveGuard(dirty);

  const index = useMemo(() => sourceIndex(data), [data]);
  const used = usedSources(draft);
  const name = fullName(data.profile);
  const render = useMemo(() => resolveCv(draft, data), [draft, data]);
  const preview = useCvPreview(name ? render : null);

  const titleError = submitted && draft.title.trim() === "" ? "Donnez un titre à ce CV." : null;
  const emptySectionTitle = draft.sections.some((s) => s.included && s.title.trim() === "");

  const focusHeading = (key: string) => window.setTimeout(() => headings.current.get(key)?.focus(), 0);

  async function onSave(event?: FormEvent) {
    event?.preventDefault();
    if (saving) return;
    setSubmitted(true);
    setFailure(null);
    if (draft.title.trim() === "" || emptySectionTitle) return;
    setSaving(true);
    try {
      const next = toDraft(await cvs.save(id, draft));
      setDraft(next);
      onSaved(next);
      setSubmitted(false);
      setAnnounce("CV enregistré.");
    } catch (error) {
      setFailure(userMessage(error)); // le brouillon est conservé
    } finally {
      setSaving(false);
    }
  }

  function add(kind: DraftSection["kind"], source: Source) {
    setDraft((d) => addEntry(d, kind, source));
    setAnnounce(`« ${source.label} » ajouté au CV.`);
    focusHeading(`${kind}:sur-le-cv`);
  }

  function remove(kind: DraftSection["kind"], i: number, label: string) {
    setDraft((d) => removeEntry(d, kind, i));
    setAnnounce(`« ${label} » retiré du CV.`);
    focusHeading(`${kind}:sur-le-cv`);
  }

  const target = targets.find((t) => t.id === draft.targetId);
  const model = templateInfo(draft.template);
  const order = model.recommendedOrder;
  const orderDiffers = order !== null && draft.sections.some((s, i) => s.kind !== order[i]);

  return (
    <>
      <PageHeader
        title={saved.title}
        description={
          <>
            Choisissez ce qui figure sur ce CV et dans quel ordre. Le contenu vient de votre profil&nbsp;: corrigez-le{" "}
            <a href={hrefOf("profil")} className={LINK}>
              dans le profil
            </a>
            , ce CV suivra.
          </>
        }
        actions={back}
      />
      <p role="status" className="sr-only">
        {announce}
      </p>

      <div className="@container mt-6">
        <div className="grid gap-8 @4xl:grid-cols-[minmax(24rem,1fr)_minmax(20rem,1fr)]">
          <form onSubmit={(e) => void onSave(e)} noValidate className="flex min-w-0 flex-col gap-8">
            <Section id="cv-infos" title="Informations générales">
              <div className="flex flex-col gap-4">
                <TextField
                  label="Titre du CV"
                  hint="Pour vous y retrouver ; il n'apparaît pas sur le CV."
                  value={draft.title}
                  onChange={(e) => {
                    const title = e.currentTarget.value;
                    setDraft((d) => ({ ...d, title }));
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
                    setDraft((d) => ({ ...d, targetId }));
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

            <Section
              id="cv-modele"
              title="Mise en page"
              description={"Le modèle ne change que la présentation\u00a0: le contenu et l'ordre des rubriques restent les vôtres."}
            >
              <div className="flex flex-col gap-3">
                <TemplatePicker
                  name="modele"
                  value={draft.template}
                  onChange={(template) => {
                    setDraft((d) => ({ ...d, template }));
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
                        setDraft((d) => applySectionOrder(d, order));
                        setAnnounce("Rubriques rangées dans l'ordre conseillé.");
                      }}
                    >
                      Ranger les rubriques dans cet ordre
                    </Button>
                  </div>
                )}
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
                      onChange={() => setDraft((d) => toggleContact(d, kind))}
                    />
                  );
                })}
              </div>
            </Section>

            <Section
              id="cv-rubriques"
              title="Rubriques"
              description="Cochez les rubriques à afficher. Leur ordre ici est celui du CV."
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
                    submitted={submitted}
                    headingRef={(key, el) => {
                      if (el) headings.current.set(key, el);
                      else headings.current.delete(key);
                    }}
                    onMove={(delta) => setDraft((d) => moveSection(d, i, delta))}
                    onUpdate={(patch) => setDraft((d) => updateSection(d, section.kind, patch))}
                    onMoveEntry={(entry, delta) => setDraft((d) => moveEntry(d, section.kind, entry, delta))}
                    onRemoveEntry={(entry, label) => remove(section.kind, entry, label)}
                    onToggleItem={(entry, item) => setDraft((d) => toggleItem(d, section.kind, entry, item))}
                    onAdd={(source) => add(section.kind, source)}
                  />
                ))}
              </ol>
            </Section>

            <div className="sticky bottom-0 z-10 -mx-1 flex flex-col gap-2 border-t border-rule bg-paper px-1 py-3">
              {submitted && (titleError || emptySectionTitle) && (
                <Notice tone="danger" role="alert">
                  Le CV n'a pas été enregistré : corrigez les champs signalés.
                </Notice>
              )}
              {failure && (
                <Notice tone="danger" role="alert">
                  {failure}
                </Notice>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" variant="primary" loading={saving} loadingLabel="Enregistrement…" disabled={!dirty}>
                  Enregistrer le CV
                </Button>
                <Button
                  variant="secondary"
                  disabled={!dirty || saving}
                  onClick={() => {
                    setDraft(saved);
                    setSubmitted(false);
                    setFailure(null);
                    setAnnounce("Modifications annulées.");
                  }}
                >
                  Annuler les modifications
                </Button>
                <span className="text-sm text-ink-muted">{dirty ? "Modifications non enregistrées." : "Tout est enregistré."}</span>
              </div>
            </div>
          </form>

          <section aria-labelledby="cv-apercu-titre" className="min-w-0">
            <div className="flex flex-col gap-4 @4xl:sticky @4xl:top-0">
              <h2 id="cv-apercu-titre" className="font-serif text-xl font-semibold text-ink">
                Aperçu
              </h2>
              {name ? (
                <>
                  {preview.kind === "unavailable" ? <DesktopOnly /> : <PreviewStatus state={preview} />}
                  <ExportButtons data={render} ready={preview.kind === "ready"} />
                  <PreviewPages state={preview} />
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

function SectionEditor({
  section,
  position,
  count,
  data,
  index,
  used,
  submitted,
  headingRef,
  onMove,
  onUpdate,
  onMoveEntry,
  onRemoveEntry,
  onToggleItem,
  onAdd,
}: {
  section: DraftSection;
  position: number;
  count: number;
  data: ProfileData;
  index: Map<string, Source>;
  used: Set<string>;
  submitted: boolean;
  headingRef: (key: string, el: HTMLElement | null) => void;
  onMove: (delta: number) => void;
  onUpdate: (patch: Partial<Pick<DraftSection, "title" | "included">>) => void;
  onMoveEntry: (entry: number, delta: number) => void;
  onRemoveEntry: (entry: number, label: string) => void;
  onToggleItem: (entry: number, item: string) => void;
  onAdd: (source: Source) => void;
}) {
  const label = SECTION_LABEL[section.kind];
  const headingId = `rubrique-${section.kind}`;
  const route = hrefOf(SECTION_ROUTE[section.kind]);
  const all = sourcesFor(section.kind, data);
  const available = all.filter((s) => !used.has(sourceKey(s.type, s.id)));

  return (
    <li aria-labelledby={headingId} className="flex flex-col gap-3 border-t border-rule py-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="text-lg font-semibold text-ink">
          {label}
          {!section.included && <span className="font-normal text-ink-muted"> (non affichée)</span>}
        </h3>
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
            error={submitted && section.title.trim() === "" ? "Donnez un titre à cette rubrique." : null}
          />

          {section.kind === "summary" ? (
            data.profile.careerSummary ? (
              <div className="flex flex-col gap-1">
                <p className="line-clamp-3 max-w-[70ch] text-ink-muted">{data.profile.careerSummary}</p>
                <a href={route} className={`${LINK} self-start text-sm`}>
                  Modifier la présentation dans Identité
                </a>
              </div>
            ) : (
              <Notice tone="info">
                Votre présentation est vide : rien ne s'affichera.{" "}
                <a href={route} className={LINK}>
                  Rédigez-la dans Identité
                </a>
                .
              </Notice>
            )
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
                        <li key={sourceKey(entry.sourceType, entry.sourceId)} className="flex flex-col gap-2 py-2">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-ink">{name}</p>
                              {source?.detail && <p className="text-sm text-ink-muted">{source.detail}</p>}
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
                          {items.length > 0 && (
                            <details className="rounded-md bg-sunken px-3 py-2">
                              <summary className="cursor-pointer text-sm font-semibold text-ink">
                                Éléments affichés : {shown} sur {items.length}
                              </summary>
                              <div className="mt-2 flex flex-col">
                                {items.map((it) => (
                                  <CheckboxField
                                    key={it.id}
                                    label={it.text}
                                    checked={!entry.hiddenItems.includes(it.id)}
                                    onChange={() => onToggleItem(i, it.id)}
                                  />
                                ))}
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
