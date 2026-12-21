import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { hrefOf, matchHref } from "../../app/routing";
import { useLeaveGuard } from "../../app/useRoute";
import { analyzeOffer, LABEL_MAX, QUOTE_MAX, REQUIREMENTS_MAX, type KnownTerm } from "../../core/offers/analyze";
import { OFFER_LIMITS } from "../../core/offers/offer";
import {
  countByImportance,
  draftFromAnalysis,
  draftFromSaved,
  rowErrors,
  toInput,
  type InfoKey,
  type ReviewDraft,
  type ReviewRow,
} from "../../core/offers/review";
import { userMessage } from "../../lib/errors";
import {
  CommandError,
  CONTRACT_TYPES,
  EXPERIENCE_LEVELS,
  IMPORTANCES,
  jobOffers,
  NativeUnavailableError,
  REQUIREMENT_CATEGORIES,
  type Importance,
  type OfferReview,
  type RequirementCategory,
} from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { DesktopOnly } from "../../ui/DesktopOnly";
import { SelectField, TextField } from "../../ui/Field";
import { PageBody, PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { CONTRACT_LABEL, LEVEL_LABEL } from "../targets/labels";
import { CATEGORY_LABEL, GROUP_TITLE, IMPORTANCE_LABEL, requirementSummary } from "./labels";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; review: OfferReview; terms: KnownTerm[] }
  | { kind: "not-found" }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

async function load(id: string): Promise<Load> {
  try {
    const [review, terms] = await Promise.all([jobOffers.review(id), jobOffers.terms()]);
    return { kind: "ready", review, terms };
  } catch (error) {
    if (error instanceof NativeUnavailableError) return { kind: "unavailable" };
    if (error instanceof CommandError && error.payload.kind === "not_found") return { kind: "not-found" };
    return { kind: "error", message: userMessage(error) };
  }
}

/** Exigences d'une offre (§4.4) : proposées par l'analyse, vérifiées par l'utilisateur, puis enregistrées. */
export function OfferReviewPage({ id }: { id: string }) {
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
    <a href={hrefOf("offres")} className="text-accent underline underline-offset-2">
      Toutes mes offres
    </a>
  );
  switch (state.kind) {
    case "loading":
      return (
        <>
          <PageHeader title="Exigences de l'offre" actions={back} />
          <p className="mt-6 text-ink-muted">Analyse du texte…</p>
        </>
      );
    case "unavailable":
      return (
        <>
          <PageHeader title="Exigences de l'offre" actions={back} />
          <DesktopOnly />
        </>
      );
    case "not-found":
      return <PageHeader title="Offre introuvable" description="Cette offre n'existe plus : elle a peut-être été supprimée." actions={back} />;
    case "error":
      return (
        <>
          <PageHeader title="Exigences de l'offre" actions={back} />
          <Notice tone="danger" variant="block" className="mt-6" role="alert">
            {state.message}
          </Notice>
        </>
      );
    case "ready":
      return <Review id={id} loaded={state.review} terms={state.terms} back={back} />;
  }
}

const GROUPS = ["added", ...REQUIREMENT_CATEGORIES] as const;

function Review({ id, loaded, terms, back }: { id: string; loaded: OfferReview; terms: KnownTerm[]; back: ReactNode }) {
  const [saved, setSaved] = useState(loaded);
  const { offer } = saved;
  const analysis = useMemo(() => analyzeOffer(offer.text, offer.title, terms), [offer.text, offer.title, terms]);
  // Jamais vérifiée, ou texte modifié depuis : l'analyse est proposée d'emblée.
  const fresh = loaded.offer.reviewedAt === null || loaded.offer.reviewStale;
  const [draft, setDraft] = useState<ReviewDraft>(() =>
    fresh ? draftFromAnalysis(loaded.offer, loaded.requirements, analysis) : draftFromSaved(loaded.offer, loaded.requirements),
  );
  const [dirty, setDirty] = useState(false);
  const [removed, setRemoved] = useState<{ row: ReviewRow; index: number } | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useLeaveGuard(dirty);

  const errors = rowErrors(draft.rows);
  const counts = countByImportance(draft.rows);
  const unmatched = analysis.unmatched.filter((s) => !draft.rows.some((r) => r.quote === s));
  const full = draft.rows.length >= REQUIREMENTS_MAX;

  const focus = (selector: string) => requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(selector)?.focus());
  const change = (next: (d: ReviewDraft) => ReviewDraft) => {
    setDraft(next);
    setDirty(true);
    setNotice(null);
  };
  const setInfo = (key: InfoKey, value: string) => change((d) => ({ ...d, info: { ...d.info, [key]: value } }));
  const setRow = (key: string, patch: Partial<ReviewRow>) =>
    change((d) => ({ ...d, rows: d.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));

  function add(label: string, quote: string | null) {
    const key = crypto.randomUUID();
    change((d) => ({
      ...d,
      rows: [...d.rows, { key, group: "added", category: "skill", label, importance: "to_confirm", origin: "user", quote, cue: null }],
    }));
    focus(`[data-row="${key}"] input`);
  }

  function remove(row: ReviewRow) {
    setRemoved({ row, index: draft.rows.indexOf(row) });
    change((d) => ({ ...d, rows: d.rows.filter((r) => r.key !== row.key) }));
    focus("[data-undo]");
  }

  function undo() {
    if (!removed) return;
    change((d) => ({ ...d, rows: [...d.rows.slice(0, removed.index), removed.row, ...d.rows.slice(removed.index)] }));
    focus(`[data-row="${removed.row.key}"] input`);
    setRemoved(null);
  }

  function reanalyze() {
    setDraft(draftFromAnalysis(offer, toInput(offer, draft).requirements, analysis));
    setDirty(true);
    setRemoved(null);
    setNotice({ ok: true, text: "Texte analysé à nouveau. Vos ajouts et vos corrections sont conservés." });
  }

  async function save() {
    if (saving) return;
    if (errors.size > 0) {
      setShowErrors(true);
      focus("[aria-invalid='true']");
      return;
    }
    setSaving(true);
    try {
      const result = await jobOffers.saveReview(id, toInput(offer, draft));
      setSaved(result);
      setDraft(draftFromSaved(result.offer, result.requirements));
      setDirty(false);
      setRemoved(null);
      setShowErrors(false);
      setNotice({ ok: true, text: "Vérification enregistrée." });
    } catch (error) {
      setNotice({ ok: false, text: userMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  const infoHint = (key: InfoKey) => {
    const quote = draft.infoQuote[key];
    return quote === undefined ? undefined : `Proposé d'après : « ${quote} »`;
  };
  const missions = draft.rows.filter((r) => r.category === "mission").length;
  const reviewed = offer.reviewedAt !== null && !offer.reviewStale;

  return (
    // Marge de défilement : un champ atteint au clavier n'est jamais caché par la barre d'enregistrement.
    <div ref={root} className="[&_:is(a,button,input,select)]:scroll-mb-24">
      <PageHeader title={`Exigences : ${offer.title}`} description="Ce que l'offre demande, avec la phrase d'où vient chaque exigence." actions={back} />
      <div className="mt-6">
        <PageBody>
          <div className="flex flex-col gap-3">
            {!reviewed && (
              <Notice tone={offer.reviewStale ? "warning" : "info"} variant="block">
                {offer.reviewStale
                  ? "Le texte de l'offre a changé depuis votre vérification. Il a été analysé à nouveau : vos ajouts et vos corrections sont conservés, à relire. "
                  : "Ces exigences sont proposées par une analyse automatique, qui peut en oublier ou se tromper. "}
                Rien n'est enregistré tant que vous n'avez pas cliqué sur « Enregistrer la vérification ».
              </Notice>
            )}
            <p className="text-ink">
              {requirementSummary(counts)}
              {missions > 0 && ` · ${missions} ${missions > 1 ? "missions" : "mission"}`}
            </p>
            <details>
              <summary className="w-fit cursor-pointer text-accent underline underline-offset-2">Lire le texte de l'offre</summary>
              <p className="mt-2 max-w-[80ch] border-l-2 border-rule pl-4 break-words whitespace-pre-wrap text-ink">{offer.text}</p>
            </details>
            <div className="flex flex-wrap gap-2">
              <Button icon={<Plus aria-hidden="true" className="size-4" />} onClick={() => add("", null)} disabled={full}>
                Ajouter une exigence
              </Button>
              {reviewed && (
                <Button variant="tertiary" icon={<RotateCcw aria-hidden="true" className="size-4" />} onClick={reanalyze}>
                  Analyser à nouveau
                </Button>
              )}
              {reviewed && offer.requirementCount > 0 && (
                <a href={matchHref(id)} className="self-center text-accent underline underline-offset-2">
                  Comparer à mon profil
                </a>
              )}
            </div>
            {full && <Notice tone="warning">Une offre compte au plus {REQUIREMENTS_MAX} exigences et missions. Retirez-en pour en ajouter.</Notice>}
          </div>

          <Section id="offre-poste" title="Le poste">
            <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
              <TextField
                label="Entreprise"
                optional
                hint={infoHint("company")}
                value={draft.info.company}
                maxLength={OFFER_LIMITS.company}
                onChange={(e) => setInfo("company", e.currentTarget.value)}
              />
              <TextField
                label="Lieu"
                optional
                hint={infoHint("location")}
                value={draft.info.location}
                maxLength={OFFER_LIMITS.location}
                onChange={(e) => setInfo("location", e.currentTarget.value)}
              />
              <SelectField label="Contrat" optional hint={infoHint("contractType")} value={draft.info.contractType} onChange={(e) => setInfo("contractType", e.currentTarget.value)}>
                <option value="">Non précisé</option>
                {CONTRACT_TYPES.map((c) => (
                  <option key={c} value={c}>
                    {CONTRACT_LABEL[c]}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Niveau demandé"
                optional
                hint={infoHint("experienceLevel")}
                value={draft.info.experienceLevel}
                onChange={(e) => setInfo("experienceLevel", e.currentTarget.value)}
              >
                <option value="">Non précisé</option>
                {EXPERIENCE_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {LEVEL_LABEL[l]}
                  </option>
                ))}
              </SelectField>
            </div>
          </Section>

          {draft.rows.length === 0 && (
            <Notice tone="info" variant="block">
              Aucune exigence reconnue dans ce texte. Ajoutez celles que vous y lisez.
            </Notice>
          )}

          {GROUPS.map((group) => {
            const rows = draft.rows.filter((r) => r.group === group);
            if (rows.length === 0) return null;
            return (
              <Section key={group} id={`offre-${group}`} title={GROUP_TITLE[group]}>
                {group !== "mission" && (
                  <div aria-hidden="true" className={`${ROW_GRID} hidden text-sm font-semibold text-ink lg:grid`}>
                    <span>Exigence</span>
                    <span>Rubrique</span>
                    <span>Importance</span>
                  </div>
                )}
                <ul aria-label={GROUP_TITLE[group]} className="flex flex-col">
                  {rows.map((r) => (
                    <Row
                      key={r.key}
                      row={r}
                      error={showErrors ? errors.get(r.key) : undefined}
                      showCue={r.origin === "rule" && !reviewed}
                      onChange={(patch) => setRow(r.key, patch)}
                      onRemove={() => remove(r)}
                    />
                  ))}
                </ul>
              </Section>
            );
          })}

          {unmatched.length > 0 && (
            <Section
              id="offre-a-relire"
              title="Phrases à relire"
              description="L'analyse n'a reconnu aucun terme dans ces phrases du profil recherché. Ajoutez celles qui contiennent une exigence."
            >
              <ul className="flex max-w-4xl flex-col">
                {unmatched.map((s) => (
                  <li key={s} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 border-t border-rule py-3 first:border-t-0 first:pt-0">
                    <p className="min-w-0 max-w-[70ch] flex-1 break-words text-ink">{s}</p>
                    <Button
                      variant="tertiary"
                      size="sm"
                      disabled={full}
                      aria-label={`Ajouter comme exigence : ${s}`}
                      onClick={() => add([...s].slice(0, LABEL_MAX).join(""), [...s].slice(0, QUOTE_MAX).join(""))}
                    >
                      Ajouter comme exigence
                    </Button>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <div className="sticky bottom-0 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule bg-paper py-4">
            <Button variant="primary" loading={saving} loadingLabel="Enregistrement…" onClick={() => void save()}>
              Enregistrer la vérification
            </Button>
            {removed && (
              <Button variant="tertiary" data-undo="" onClick={undo}>
                Rétablir « {removed.row.label.trim() === "" ? "exigence vide" : shorten(removed.row.label)} »
              </Button>
            )}
            <div aria-live="polite" className="min-w-0">
              {showErrors && errors.size > 0 ? (
                <Notice tone="danger">{errors.size > 1 ? `${errors.size} exigences sont à corriger.` : "Une exigence est à corriger."}</Notice>
              ) : notice ? (
                <Notice tone={notice.ok ? "success" : "danger"} role={notice.ok ? "status" : "alert"}>
                  {notice.text}
                </Notice>
              ) : removed ? (
                <span className="text-sm text-ink-muted">Exigence retirée.</span>
              ) : (
                dirty && <span className="text-sm text-ink-muted">Modifications non enregistrées.</span>
              )}
            </div>
          </div>
        </PageBody>
      </div>
    </div>
  );
}

const ROW_GRID = "max-w-5xl gap-x-4 gap-y-2 lg:grid-cols-[minmax(0,1fr)_11rem_11rem_6rem]";
const shorten = (s: string) => ([...s].length > 40 ? `${[...s].slice(0, 39).join("")}…` : s);
const ERROR_TEXT = { required: "Écrivez l'exigence, ou retirez-la.", too_long: `Texte trop long : ${LABEL_MAX} caractères au plus.` } as const;
/** Colonnes titrées sur grand écran : les libellés restent lus par les lecteurs d'écran. */
const COLUMN = "lg:[&>label]:sr-only";

function Row({
  row,
  error,
  showCue,
  onChange,
  onRemove,
}: {
  row: ReviewRow;
  error: keyof typeof ERROR_TEXT | undefined;
  showCue: boolean;
  onChange: (patch: Partial<ReviewRow>) => void;
  onRemove: () => void;
}) {
  const mission = row.category === "mission";
  const name = row.label.trim() === "" ? "exigence vide" : row.label;
  return (
    // `relative` : les libellés masqués restent dans la zone de défilement de la page.
    <li data-row={row.key} className="relative border-t border-rule py-3 first:border-t-0">
      <div role="group" aria-label={name} className={`${ROW_GRID} grid sm:grid-cols-2`}>
        <TextField
          label={mission ? "Mission" : "Exigence"}
          value={row.label}
          error={error && ERROR_TEXT[error]}
          // Un libellé corrigé devient le vôtre : il sera reconnu dans les offres suivantes.
          onChange={(e) => onChange({ label: e.currentTarget.value, origin: "user" })}
          className={`${COLUMN} sm:col-span-2 ${mission ? "lg:col-span-3" : "lg:col-span-1"}`}
        />
        {!mission && (
          <>
            <SelectField
              label="Rubrique"
              value={row.category}
              onChange={(e) => onChange({ category: e.currentTarget.value as RequirementCategory, origin: "user" })}
              className={COLUMN}
            >
              {REQUIREMENT_CATEGORIES.filter((c) => c !== "mission").map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Importance"
              value={row.importance ?? "to_confirm"}
              onChange={(e) => onChange({ importance: e.currentTarget.value as Importance, cue: null })}
              className={COLUMN}
            >
              {IMPORTANCES.map((i) => (
                <option key={i} value={i}>
                  {IMPORTANCE_LABEL[i]}
                </option>
              ))}
            </SelectField>
          </>
        )}
        <Button variant="danger-tertiary" icon={<Trash2 aria-hidden="true" className="size-4" />} aria-label={`Retirer ${name}`} onClick={onRemove} className="h-9 w-fit">
          Retirer
        </Button>
      </div>
      {row.quote !== null && !(mission && row.quote.startsWith(row.label)) && (
        <p className="mt-1 max-w-[80ch] text-sm break-words text-ink-muted">
          « {row.quote} »
          {showCue && row.cue !== null && ` — classée d'après : ${row.cue}`}
          {showCue && row.importance === "to_confirm" && " — l'offre ne dit pas clairement si c'est obligatoire"}
        </p>
      )}
      {row.quote === null && row.origin === "user" && <p className="mt-1 text-sm text-ink-muted">Ajoutée par vous.</p>}
    </li>
  );
}
