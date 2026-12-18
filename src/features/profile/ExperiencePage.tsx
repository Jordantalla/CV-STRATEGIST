import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { EMPTY_DATE, formatPeriod, toParts } from "../../core/profile/dates";
import { EXPERIENCE_LIMITS, ITEMS_MAX, validateExperience, type ExperienceValues, type ItemValues } from "../../core/profile/history";
import { fieldMessage } from "../../lib/errors";
import {
  experiences,
  type Experience,
  type ExperienceInput,
  type ExperienceKind,
  type ItemKind,
  EXPERIENCE_KINDS,
  ITEM_KINDS,
} from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { CheckboxField, MonthYearField, SelectField, TextAreaField, TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import { EditorFooter, EditorFrame, EntriesPage, useEntryForm, type EditorCallbacks } from "./entries";

const KIND_LABEL: Record<ExperienceKind, string> = {
  job: "Expérience professionnelle",
  internship: "Stage",
  apprenticeship: "Alternance",
  academic_project: "Projet académique",
  personal_project: "Projet personnel",
  volunteer: "Bénévolat",
  freelance: "Mission indépendante",
};

/** Contrats proposés pour un emploi (stage, alternance et indépendant sont déjà des types). */
const JOB_CONTRACTS = [
  { value: "permanent", label: "CDI" },
  { value: "fixed_term", label: "CDD" },
  { value: "temporary", label: "Intérim" },
  { value: "student_job", label: "Emploi étudiant" },
] as const;
const CONTRACT_LABEL: Record<string, string> = Object.fromEntries(JOB_CONTRACTS.map((c) => [c.value, c.label]));

const ITEM_LABEL: Record<ItemKind, string> = {
  mission: "Mission",
  responsibility: "Responsabilité",
  achievement: "Réalisation",
  result: "Résultat mesurable",
};

const isProject = (kind: string) => kind === "academic_project" || kind === "personal_project";

let keySeed = 0;
const newKey = () => `nouvel-element-${++keySeed}`;

function toValues(e: Experience | null): ExperienceValues {
  if (!e)
    return {
      kind: "",
      title: "",
      organization: "",
      contractType: "",
      start: EMPTY_DATE,
      end: EMPTY_DATE,
      isCurrent: false,
      location: "",
      tools: "",
      items: [],
    };
  return {
    kind: e.kind,
    title: e.title,
    organization: e.organization ?? "",
    contractType: e.contractType ?? "",
    start: toParts(e.startDate),
    end: toParts(e.endDate),
    isCurrent: e.isCurrent,
    location: e.location ?? "",
    tools: e.tools ?? "",
    items: e.items.map((i) => ({ key: i.id, id: i.id, kind: i.kind, text: i.text })),
  };
}

const API = { list: experiences.list, remove: experiences.remove };

/** Rubrique « Expériences » du profil (cahier des charges §4.1 D). */
export function ExperiencePage() {
  return (
    <EntriesPage
      route="profil/experiences"
      title="Expériences"
      description="Emplois, stages, alternances, projets, bénévolat, missions indépendantes. Détaillez chaque mission ou réalisation sur une ligne : vous choisirez ensuite lesquelles figurent dans chaque CV."
      api={API}
      entity="l'expérience"
      nameOf={(e) => e.title}
      text={{
        add: "Ajouter une expérience",
        saved: "Expérience enregistrée.",
        deleted: "Expérience supprimée.",
        loading: "Chargement des expériences…",
        emptyTitle: "Aucune expérience enregistrée.",
        emptyText: "Ajoutez vos emplois, stages et projets. Un projet personnel ou académique est une vraie expérience à valoriser.",
        listLabel: "Expériences enregistrées",
        deleteTitle: "Supprimer cette expérience ?",
      }}
      deleteText={deleteSentence}
      renderMeta={(item) => (
        <>
          <p>
            {[KIND_LABEL[item.kind], item.contractType ? CONTRACT_LABEL[item.contractType] : null, item.organization, item.location]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {formatPeriod(item.startDate, item.endDate, item.isCurrent) && <p>{formatPeriod(item.startDate, item.endDate, item.isCurrent)}</p>}
        </>
      )}
      renderBody={(item) => (
        <>
          {item.items.length > 0 && (
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-ink">
              {item.items.map((i) => (
                <li key={i.id}>
                  <span className="text-ink-muted">{ITEM_LABEL[i.kind]} : </span>
                  {i.text}
                </li>
              ))}
            </ul>
          )}
          {item.tools && (
            <p className="mt-2 text-ink">
              <span className="text-ink-muted">Outils : </span>
              {item.tools}
            </p>
          )}
        </>
      )}
      renderEditor={(initial, callbacks) => <ExperienceEditor key={initial?.id ?? "new"} initial={initial} {...callbacks} />}
    />
  );
}

/** « « X » et ses 2 éléments détaillés seront supprimés de votre profil. » */
function deleteSentence(e: Experience): string {
  const n = e.items.length;
  if (n === 0) return `« ${e.title} » sera supprimée de votre profil.`;
  if (n === 1) return `« ${e.title} » et son élément détaillé seront supprimés de votre profil.`;
  return `« ${e.title} » et ses ${n} éléments détaillés seront supprimés de votre profil.`;
}

const ORDER = ["kind", "contractType", "title", "organization", "startDate", "endDate", "location", "tools"] as const;

function ExperienceEditor({ initial, ...callbacks }: { initial: Experience | null } & EditorCallbacks<Experience>) {
  // Élément à refocaliser après la prochaine mise à jour de la liste.
  const focusItem = useRef<string | null>(null);
  const setFocusItem = (key: string) => {
    focusItem.current = key;
  };

  const formRef = useRef<HTMLFormElement>(null);
  const f = useEntryForm({
    ...callbacks,
    formRef,
    initial: toValues(initial),
    validate: validateExperience,
    order: ORDER,
    limits: EXPERIENCE_LIMITS,
    firstField: "kind",
    extraInvalid: (c) => {
      const key = Object.keys(c.itemErrors)[0];
      return key ? `[data-item-focus="texte-${key}"]` : null;
    },
    save: (v, c) => {
      const input: ExperienceInput = {
        kind: v.kind as ExperienceKind,
        title: v.title,
        organization: v.organization.trim() || null,
        contractType: v.kind === "job" && v.contractType !== "" ? (v.contractType as ExperienceInput["contractType"]) : null,
        startDate: c.startDate,
        endDate: v.isCurrent ? null : c.endDate,
        isCurrent: v.isCurrent,
        location: v.location.trim() || null,
        tools: v.tools.trim() || null,
        items: v.items.map((i) => ({ ...(i.id ? { id: i.id } : {}), kind: i.kind as ItemKind, text: i.text })),
      };
      return initial ? experiences.update(initial.id, input) : experiences.create(input);
    },
  });
  const { values, set, errorOf, submitted, server, onSubmit } = f;
  const check = f.checked;

  useEffect(() => {
    if (!focusItem.current) return;
    const target = formRef.current?.querySelector<HTMLElement>(`[data-item-focus="${focusItem.current}"]`);
    if (!target) return;
    target.focus();
    focusItem.current = null;
  });

  const setItems = (update: (items: ItemValues[]) => ItemValues[]) => set("items", update(values.items));

  const addItem = () => {
    const key = newKey();
    setItems((items) => [...items, { key, kind: "mission", text: "" }]);
    setFocusItem(`texte-${key}`);
  };

  const removeItem = (index: number) => {
    const next = values.items[index + 1] ?? values.items[index - 1];
    setItems((items) => items.filter((_, i) => i !== index));
    setFocusItem(next ? `texte-${next.key}` : "ajouter-element");
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    const moving = values.items[index];
    if (!moving || target < 0 || target >= values.items.length) return;
    setItems((items) => {
      const copy = [...items];
      [copy[index], copy[target]] = [copy[target] as ItemValues, copy[index] as ItemValues];
      return copy;
    });
    // Le focus suit l'élément déplacé ; en bout de liste, il passe sur l'autre bouton.
    const atEdge = (delta === -1 && target === 0) || (delta === 1 && target === values.items.length - 1);
    setFocusItem(`${atEdge ? (delta === -1 ? "bas" : "haut") : delta === -1 ? "haut" : "bas"}-${moving.key}`);
  };

  const project = isProject(values.kind);

  return (
    <EditorFrame title={initial ? `Modifier l'expérience ${initial.title}` : "Nouvelle expérience"}>
      <form ref={formRef} onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-5">
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <SelectField label="Type d'expérience" name="kind" value={values.kind} error={errorOf("kind")} onChange={(e) => set("kind", e.currentTarget.value)}>
            <option value="">Choisir…</option>
            {EXPERIENCE_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </SelectField>
          {values.kind === "job" ? (
            <SelectField label="Type de contrat" optional name="contractType" value={values.contractType} onChange={(e) => set("contractType", e.currentTarget.value)}>
              <option value="">Non précisé</option>
              {JOB_CONTRACTS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </SelectField>
          ) : (
            <div aria-hidden="true" className="hidden sm:block" />
          )}
          <TextField
            label={project ? "Nom du projet" : "Intitulé du poste"}
            name="title"
            hint={project ? undefined : "Exemple : Conseiller technique FTTH"}
            value={values.title}
            maxLength={EXPERIENCE_LIMITS.title}
            error={errorOf("title")}
            onChange={(e) => set("title", e.currentTarget.value)}
          />
          <TextField
            label={project ? "Établissement ou cadre" : "Entreprise ou organisation"}
            optional
            name="organization"
            value={values.organization}
            maxLength={EXPERIENCE_LIMITS.organization}
            error={errorOf("organization")}
            onChange={(e) => set("organization", e.currentTarget.value)}
          />
          <MonthYearField legend="Début" optional name="startDate" value={values.start} error={errorOf("startDate")} onChange={(v) => set("start", v)} />
          <div className="flex flex-col gap-1">
            <MonthYearField
              legend="Fin"
              optional
              name="endDate"
              value={values.isCurrent ? EMPTY_DATE : values.end}
              disabled={values.isCurrent}
              error={errorOf("endDate")}
              onChange={(v) => set("end", v)}
            />
            <CheckboxField
              label="En cours"
              name="isCurrent"
              checked={values.isCurrent}
              onChange={(e) => {
                const checked = e.currentTarget.checked;
                f.update((v) => ({ ...v, isCurrent: checked, end: checked ? EMPTY_DATE : v.end }));
              }}
            />
          </div>
          <TextField
            label="Lieu"
            optional
            name="location"
            hint="Ville et pays, ou « à distance »"
            value={values.location}
            maxLength={EXPERIENCE_LIMITS.location}
            error={errorOf("location")}
            onChange={(e) => set("location", e.currentTarget.value)}
          />
          <TextField
            label="Outils utilisés"
            optional
            name="tools"
            hint="Séparés par des virgules"
            value={values.tools}
            maxLength={EXPERIENCE_LIMITS.tools}
            error={errorOf("tools")}
            onChange={(e) => set("tools", e.currentTarget.value)}
          />
        </div>

        <fieldset className="flex max-w-3xl flex-col gap-3">
          <legend className="font-semibold text-ink">
            Éléments détaillés <span className="font-normal text-ink-muted">(facultatif)</span>
          </legend>
          <p className="-mt-1 text-sm text-ink-muted">
            Une ligne par mission, responsabilité, réalisation ou résultat. Écrivez seulement ce que vous avez réellement fait ; chiffrez un résultat
            quand vous le pouvez.
          </p>
          {server?.field === "items" && (
            <Notice tone="danger" role="alert">
              {fieldMessage("items", server.code)}
            </Notice>
          )}
          {values.items.length > 0 && (
            <ol className="flex flex-col gap-3">
              {values.items.map((item, index) => {
                const n = index + 1;
                const code = submitted ? check.itemErrors[item.key] : undefined;
                const error = code
                  ? code === "required"
                    ? `L'élément ${n} est vide : écrivez son texte ou retirez-le.`
                    : `L'élément ${n} est trop long : ${EXPERIENCE_LIMITS.itemText} caractères au plus.`
                  : null;
                return (
                  <li key={item.key} className="grid grid-cols-[11rem_minmax(0,1fr)_auto] items-start gap-2 border-l-2 border-rule pl-3">
                    <SelectField
                      label={`Type de l'élément ${n}`}
                      value={item.kind}
                      onChange={(e) => {
                        const kind = e.currentTarget.value;
                        setItems((items) => items.map((i) => (i.key === item.key ? { ...i, kind } : i)));
                      }}
                    >
                      {ITEM_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {ITEM_LABEL[k]}
                        </option>
                      ))}
                    </SelectField>
                    <TextAreaField
                      label={`Texte de l'élément ${n}`}
                      data-item-focus={`texte-${item.key}`}
                      rows={2}
                      value={item.text}
                      maxLength={EXPERIENCE_LIMITS.itemText}
                      error={error}
                      onChange={(e) => {
                        const text = e.currentTarget.value;
                        setItems((items) => items.map((i) => (i.key === item.key ? { ...i, text } : i)));
                      }}
                    />
                    <div className="flex gap-0.5 pt-6">
                      <IconButton
                        label={`Monter l'élément ${n}`}
                        focusId={`haut-${item.key}`}
                        disabled={index === 0}
                        onClick={() => moveItem(index, -1)}
                      >
                        <ArrowUp aria-hidden="true" className="size-4" />
                      </IconButton>
                      <IconButton
                        label={`Descendre l'élément ${n}`}
                        focusId={`bas-${item.key}`}
                        disabled={index === values.items.length - 1}
                        onClick={() => moveItem(index, 1)}
                      >
                        <ArrowDown aria-hidden="true" className="size-4" />
                      </IconButton>
                      <IconButton label={`Retirer l'élément ${n}`} danger onClick={() => removeItem(index)}>
                        <X aria-hidden="true" className="size-4" />
                      </IconButton>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              data-item-focus="ajouter-element"
              icon={<Plus aria-hidden="true" className="size-4" />}
              disabled={values.items.length >= ITEMS_MAX}
              onClick={addItem}
            >
              Ajouter un élément
            </Button>
            {values.items.length >= ITEMS_MAX && <p className="text-sm text-ink-muted">{ITEMS_MAX} éléments au plus par expérience.</p>}
          </div>
        </fieldset>

        <EditorFooter
          form={f}
          notSaved="L'expérience n'a pas été enregistrée"
          submitLabel={initial ? "Enregistrer les modifications" : "Enregistrer l'expérience"}
          onCancel={callbacks.onCancel}
        />
      </form>
    </EditorFrame>
  );
}

/** Bouton icône de 32 px avec nom accessible (et info-bulle identique). */
function IconButton({
  label,
  focusId,
  danger = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  focusId?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-item-focus={focusId}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex size-8 items-center justify-center rounded-md transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
        danger ? "text-danger hover:bg-danger-subtle" : "text-ink-muted hover:bg-sunken hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
