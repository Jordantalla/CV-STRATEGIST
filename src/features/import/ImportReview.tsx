import { useState, type ReactNode } from "react";
import type { ProfileData } from "../../core/profile/gaps";
import {
  CONTACT_KINDS,
  EXPERIENCE_KINDS,
  OVERALL_LEVELS,
  SKILL_CATEGORIES,
  type CertificationInput,
  type EducationInput,
  type ExperienceInput,
  type LanguageInput,
  type ProjectInput,
  type SkillInput,
} from "../../lib/ipc";
import { Button } from "../../ui/Button";
import { CheckboxField, MonthYearField, SelectField, TextAreaField, TextField } from "../../ui/Field";
import { Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import {
  CERTIFICATION_STATUS_OPTIONS,
  EDUCATION_STATUS_OPTIONS,
  EXPERIENCE_KIND_LABEL,
  MASTERY_OPTIONS,
  overallLabel,
  PROJECT_KIND_OPTIONS,
  SKILL_CATEGORY_LABEL,
} from "../profile/labels";
import {
  currentValue,
  IDENTITY_FIELDS,
  IDENTITY_LABEL,
  keptCount,
  reviewErrors,
  type DateKey,
  type Errors,
  type IdentityField,
  type ListKey,
  type ReviewItem,
  type ReviewState,
} from "./review";
import type { DateParts } from "../../core/profile/dates";

interface Props {
  initial: ReviewState;
  current: ProfileData;
  ignored: { title: string; lines: string[] }[];
  unclassified: string[];
  saving: boolean;
  onSave: (state: ReviewState) => void;
  onCancel: () => void;
}

const LIST_TITLE: Record<ListKey, string> = {
  experiences: "Expériences",
  education: "Formations",
  certifications: "Certifications",
  projects: "Projets",
  skills: "Compétences",
  languages: "Langues",
};

/**
 * Écran de revue de l'import : chaque élément proposé est modifiable, à
 * importer ou à écarter. Rien n'est enregistré avant « Enregistrer dans mon
 * profil ». Les points à vérifier sont écrits en clair (pas seulement en couleur).
 */
export function ImportReview({ initial, current, ignored, unclassified, saving, onSave, onCancel }: Props) {
  const [state, setState] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);
  const errors = reviewErrors(state);
  const count = keptCount(state);

  function update<K extends ListKey>(list: K, key: string, change: (it: ReviewState[K][number]) => ReviewState[K][number]) {
    setState((s) => ({ ...s, [list]: (s[list] as ReviewItem<unknown>[]).map((it) => (it.key === key ? change(it as ReviewState[K][number]) : it)) }));
  }

  function submit() {
    if (saving) return;
    if (errors.size > 0) {
      setShowErrors(true);
      // Focus sur le premier champ à corriger, dans l'ordre de la page.
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-review] [aria-invalid='true']")?.focus());
      return;
    }
    onSave(state);
  }

  const shown = (key: string): Errors => (showErrors ? (errors.get(key) ?? {}) : {});
  const fields = { update, shown };

  return (
    <div data-review className="flex flex-col gap-6">
      <Notice tone="info" variant="block">
        Vérifiez chaque élément avant de l'ajouter à votre profil : l'analyse automatique peut se tromper. Les éléments marqués « À vérifier » demandent
        une attention particulière. Rien n'est enregistré tant que vous n'avez pas cliqué sur « Enregistrer dans mon profil ».
      </Notice>

      <IdentitySection state={state} current={current} onChange={(f, v) => setState((s) => ({ ...s, identity: { ...s.identity, [f]: v } }))} />

      <ListSection list="experiences" items={state.experiences} update={update}>
        {(it) => <ExperienceFields it={it} {...fields} />}
      </ListSection>
      <ListSection list="education" items={state.education} update={update}>
        {(it) => <EducationFields it={it} {...fields} />}
      </ListSection>
      <ListSection list="certifications" items={state.certifications} update={update}>
        {(it) => <CertificationFields it={it} {...fields} />}
      </ListSection>
      <ListSection list="projects" items={state.projects} update={update}>
        {(it) => <ProjectFields it={it} {...fields} />}
      </ListSection>
      <ListSection list="skills" items={state.skills} update={update} compact>
        {(it) => <SkillFields it={it} {...fields} />}
      </ListSection>
      <ListSection list="languages" items={state.languages} update={update} compact>
        {(it) => <LanguageFields it={it} {...fields} />}
      </ListSection>

      {(ignored.length > 0 || unclassified.length > 0) && (
        <Section id="import-non-repris" title="Non repris" description="Ces informations n'ont pas d'équivalent dans le profil, ou n'ont pas pu être classées. Elles ne seront pas importées ; recopiez-les à la main si besoin.">
          <ul className="flex max-w-3xl flex-col gap-2 text-sm">
            {ignored.map((g) => (
              <li key={g.title}>
                <span className="font-semibold">{g.title}</span> : {g.lines.join(" · ") || "rubrique vide"}
              </li>
            ))}
            {unclassified.map((l, i) => (
              <li key={i} className="text-ink-muted">
                {l}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 border-t border-rule bg-paper px-1 py-3">
        <Button variant="primary" onClick={submit} loading={saving} loadingLabel="Enregistrement…" disabled={count === 0 && !hasIdentity(state)}>
          Enregistrer dans mon profil
        </Button>
        <Button variant="tertiary" onClick={onCancel} disabled={saving}>
          Abandonner l'import
        </Button>
        <p className="text-sm text-ink-muted" aria-live="polite">
          {count} élément(s) sélectionné(s)
        </p>
        {showErrors && errors.size > 0 && (
          <Notice tone="danger" role="alert" className="w-full">
            {errors.size} élément(s) à corriger avant l'enregistrement : les champs concernés sont signalés ci-dessus. Vous pouvez aussi décocher un élément
            pour ne pas l'importer.
          </Notice>
        )}
      </div>
    </div>
  );
}

const hasIdentity = (s: ReviewState) => Object.values(s.identity).some((v) => v.trim() !== "");

// --- Identité -------------------------------------------------------------------------

function IdentitySection({ state, current, onChange }: { state: ReviewState; current: ProfileData; onChange: (f: IdentityField, v: string) => void }) {
  const all: IdentityField[] = [...IDENTITY_FIELDS, ...CONTACT_KINDS];
  const kept = all.filter((f) => currentValue(current, f) !== null);
  const editable = all.filter((f) => currentValue(current, f) === null);
  return (
    <Section
      id="import-identite"
      title="Identité et coordonnées"
      description="Seuls les champs encore vides de votre profil sont remplis. Videz un champ pour ne pas l'importer."
    >
      {state.identityChecks.length > 0 && <Checks checks={state.identityChecks} />}
      {editable.length > 0 && (
        <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
          {editable.map((f) =>
            f === "careerSummary" || f === "careerObjective" ? (
              <TextAreaField
                key={f}
                label={IDENTITY_LABEL[f]}
                optional
                rows={3}
                className="sm:col-span-2"
                value={state.identity[f]}
                onChange={(e) => onChange(f, e.currentTarget.value)}
              />
            ) : (
              <TextField key={f} label={IDENTITY_LABEL[f]} optional value={state.identity[f]} onChange={(e) => onChange(f, e.currentTarget.value)} />
            ),
          )}
        </div>
      )}
      {kept.length > 0 && (
        <div className="mt-4 max-w-3xl">
          <p className="text-sm font-semibold">Déjà renseigné dans votre profil (conservé, non modifié)</p>
          <dl className="mt-1 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
            {kept.map((f) => (
              <div key={f} className="contents">
                <dt className="text-ink-muted">{IDENTITY_LABEL[f]}</dt>
                <dd className="truncate">
                  {currentValue(current, f)}
                  {state.identity[f].trim() !== "" && state.identity[f].trim() !== currentValue(current, f) && (
                    <span className="text-ink-muted"> — le CV indique « {state.identity[f]} »</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Section>
  );
}

// --- Listes ---------------------------------------------------------------------------

type Update = <K extends ListKey>(list: K, key: string, change: (it: ReviewState[K][number]) => ReviewState[K][number]) => void;

function ListSection<K extends ListKey>({
  list,
  items,
  update,
  compact = false,
  children,
}: {
  list: K;
  items: ReviewState[K];
  update: Update;
  compact?: boolean;
  children: (it: ReviewState[K][number]) => ReactNode;
}) {
  if (items.length === 0) return null;
  const all = items as ReviewItem<unknown>[];
  const selectable = all.filter((i) => !i.duplicate);
  const kept = selectable.filter((i) => i.keep).length;
  const setAll = (keep: boolean) => selectable.forEach((i) => update(list, i.key, (it) => ({ ...it, keep })));
  return (
    <Section id={`import-${list}`} title={`${LIST_TITLE[list]} (${kept} sur ${all.length} à importer)`}>
      {selectable.length > 1 && (
        <div className="mb-3 flex gap-2">
          <Button variant="tertiary" onClick={() => setAll(true)} disabled={kept === selectable.length}>
            Tout sélectionner
          </Button>
          <Button variant="tertiary" onClick={() => setAll(false)} disabled={kept === 0}>
            Tout désélectionner
          </Button>
        </div>
      )}
      <ul className={`flex max-w-3xl flex-col ${compact ? "gap-2" : "gap-4"}`}>
        {(items as ReviewState[K][number][]).map((it) => {
          const item = it as ReviewItem<unknown>;
          return (
            <li key={item.key} className={`rounded-md border border-rule p-3 ${item.keep ? "bg-surface" : "bg-paper"}`}>
              <ItemHeader item={item} onKeep={(keep) => update(list, item.key, (x) => ({ ...x, keep }))} />
              {item.keep && <div className="mt-3">{children(it)}</div>}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function summary(it: ReviewItem<unknown>): string {
  const d = it.data as Record<string, unknown>;
  const name = (d.title ?? d.degree ?? d.institution ?? d.name ?? "") as string;
  return name.trim() || "Élément sans nom";
}

function ItemHeader({ item, onKeep }: { item: ReviewItem<unknown>; onKeep: (keep: boolean) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <CheckboxField
        label={
          <span>
            <span className="font-semibold">Importer</span> « {summary(item)} »
          </span>
        }
        checked={item.keep}
        disabled={item.duplicate}
        onChange={(e) => onKeep(e.currentTarget.checked)}
        hint={
          item.duplicate
            ? "Déjà présente dans votre profil : elle ne sera pas ajoutée une seconde fois."
            : item.alreadyThere
              ? "Une entrée semblable existe déjà dans votre profil : cochez seulement s'il s'agit d'une autre entrée."
              : undefined
        }
      />
      {item.keep && item.checks.length > 0 && <Checks checks={item.checks} />}
      {item.source.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-ink-muted">Texte d'origine</summary>
          <p className="mt-1 whitespace-pre-wrap border-l-2 border-rule pl-3 text-ink-muted">{item.source.join("\n")}</p>
        </details>
      )}
    </div>
  );
}

function Checks({ checks }: { checks: string[] }) {
  return (
    <Notice tone="warning">
      <span className="font-semibold">À vérifier : </span>
      {checks.join(" ")}
    </Notice>
  );
}

// --- Champs par rubrique ------------------------------------------------------------------

interface FieldsProps<K extends ListKey> {
  it: ReviewState[K][number];
  update: Update;
  shown: (key: string) => Errors;
}

function useSetters<K extends ListKey>(list: K, it: ReviewState[K][number], update: Update) {
  type T = ReviewState[K][number]["data"];
  return {
    set: (patch: Partial<T>) => update(list, it.key, (x) => ({ ...x, data: { ...x.data, ...patch } }) as typeof x),
    setDate: (k: DateKey, v: DateParts) => update(list, it.key, (x) => ({ ...x, dates: { ...x.dates, [k]: v } })),
  };
}

const text = (v: string) => (v.trim() === "" ? null : v);

function Dates({ it, keys, shown, setDate, legends }: { it: ReviewItem<unknown>; keys: DateKey[]; shown: Errors; setDate: (k: DateKey, v: DateParts) => void; legends: Partial<Record<DateKey, string>> }) {
  return (
    <div className="flex flex-wrap gap-4">
      {keys.map((k) => (
        <MonthYearField
          key={k}
          legend={legends[k] ?? "Date"}
          optional
          name={`${it.key}-${k}`}
          value={it.dates[k] ?? { month: "", year: "" }}
          onChange={(v) => setDate(k, v)}
          error={shown[k]}
        />
      ))}
    </div>
  );
}

function ExperienceFields({ it, update, shown }: FieldsProps<"experiences">) {
  const { set, setDate } = useSetters("experiences", it, update);
  const d: ExperienceInput = it.data;
  const e = shown(it.key);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <TextField label="Intitulé du poste" value={d.title} error={e.title} onChange={(ev) => set({ title: ev.currentTarget.value })} />
      <TextField label="Organisation" optional value={d.organization ?? ""} onChange={(ev) => set({ organization: text(ev.currentTarget.value) })} />
      <SelectField label="Type d'expérience" value={d.kind ?? "job"} onChange={(ev) => set({ kind: ev.currentTarget.value as ExperienceInput["kind"] })}>
        {EXPERIENCE_KINDS.map((k) => (
          <option key={k} value={k}>
            {EXPERIENCE_KIND_LABEL[k]}
          </option>
        ))}
      </SelectField>
      <TextField label="Lieu" optional value={d.location ?? ""} onChange={(ev) => set({ location: text(ev.currentTarget.value) })} />
      <div className="sm:col-span-2">
        <Dates it={it} keys={d.isCurrent ? ["startDate"] : ["startDate", "endDate"]} shown={e} setDate={setDate} legends={{ startDate: "Début", endDate: "Fin" }} />
        <CheckboxField label="Poste occupé actuellement" checked={d.isCurrent} onChange={(ev) => set({ isCurrent: ev.currentTarget.checked })} className="mt-2" />
      </div>
      <TextAreaField
        label="Missions et réalisations"
        hint="Une ligne par élément. Vous pourrez préciser leur type (mission, réalisation, résultat) dans votre profil."
        optional
        rows={Math.min(8, Math.max(3, (it.itemsText ?? "").split("\n").length + 1))}
        className="sm:col-span-2"
        value={it.itemsText ?? ""}
        error={e.items}
        onChange={(ev) => {
          const value = ev.currentTarget.value;
          update("experiences", it.key, (x) => ({ ...x, itemsText: value }));
        }}
      />
    </div>
  );
}

function EducationFields({ it, update, shown }: FieldsProps<"education">) {
  const { set, setDate } = useSetters("education", it, update);
  const d: EducationInput = it.data;
  const e = shown(it.key);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <TextField label="Diplôme" optional value={d.degree ?? ""} onChange={(ev) => set({ degree: text(ev.currentTarget.value) })} />
      <TextField label="Établissement" value={d.institution} error={e.institution} onChange={(ev) => set({ institution: ev.currentTarget.value })} />
      <SelectField label="Statut" value={d.status ?? "obtained"} onChange={(ev) => set({ status: ev.currentTarget.value as EducationInput["status"] })}>
        {EDUCATION_STATUS_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </SelectField>
      <TextField label="Lieu" optional value={d.location ?? ""} onChange={(ev) => set({ location: text(ev.currentTarget.value) })} />
      <div className="sm:col-span-2">
        <Dates it={it} keys={["startDate", "endDate"]} shown={e} setDate={setDate} legends={{ startDate: "Début", endDate: "Fin" }} />
      </div>
      {d.description !== null && (
        <TextAreaField label="Description" optional rows={3} className="sm:col-span-2" value={d.description} onChange={(ev) => set({ description: text(ev.currentTarget.value) })} />
      )}
    </div>
  );
}

function CertificationFields({ it, update, shown }: FieldsProps<"certifications">) {
  const { set, setDate } = useSetters("certifications", it, update);
  const d: CertificationInput = it.data;
  const e = shown(it.key);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <TextField label="Nom de la certification" value={d.name} error={e.name} onChange={(ev) => set({ name: ev.currentTarget.value })} />
      <TextField label="Organisme" optional value={d.issuer ?? ""} onChange={(ev) => set({ issuer: text(ev.currentTarget.value) })} />
      <SelectField label="Statut" value={d.status ?? "obtained"} onChange={(ev) => set({ status: ev.currentTarget.value as CertificationInput["status"] })}>
        {CERTIFICATION_STATUS_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </SelectField>
      <Dates it={it} keys={["date"]} shown={e} setDate={setDate} legends={{ date: "Date" }} />
    </div>
  );
}

function ProjectFields({ it, update, shown }: FieldsProps<"projects">) {
  const { set } = useSetters("projects", it, update);
  const d: ProjectInput = it.data;
  const e = shown(it.key);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <TextField label="Nom du projet" value={d.name} error={e.name} onChange={(ev) => set({ name: ev.currentTarget.value })} />
      <SelectField label="Type de projet" value={d.kind ?? "personal"} onChange={(ev) => set({ kind: ev.currentTarget.value as ProjectInput["kind"] })}>
        {PROJECT_KIND_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </SelectField>
      <TextField label="Technologies" optional className="sm:col-span-2" value={d.technologies ?? ""} onChange={(ev) => set({ technologies: text(ev.currentTarget.value) })} />
      <TextAreaField label="Description" optional rows={3} className="sm:col-span-2" value={d.description ?? ""} onChange={(ev) => set({ description: text(ev.currentTarget.value) })} />
    </div>
  );
}

function SkillFields({ it, update, shown }: FieldsProps<"skills">) {
  const { set } = useSetters("skills", it, update);
  const d: SkillInput = it.data;
  const e = shown(it.key);
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <TextField label="Compétence" value={d.name} error={e.name} onChange={(ev) => set({ name: ev.currentTarget.value })} />
      <SelectField label="Catégorie" value={d.category ?? "technical"} onChange={(ev) => set({ category: ev.currentTarget.value as SkillInput["category"] })}>
        {SKILL_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {SKILL_CATEGORY_LABEL[c]}
          </option>
        ))}
      </SelectField>
      <SelectField label="Mise en pratique" value={d.masteryStatus ?? "theoretical"} onChange={(ev) => set({ masteryStatus: ev.currentTarget.value as SkillInput["masteryStatus"] })}>
        {MASTERY_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </SelectField>
    </div>
  );
}

function LanguageFields({ it, update, shown }: FieldsProps<"languages">) {
  const { set } = useSetters("languages", it, update);
  const d: LanguageInput = it.data;
  const e = shown(it.key);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <TextField label="Langue" value={d.name} error={e.name} onChange={(ev) => set({ name: ev.currentTarget.value })} />
      <SelectField label="Niveau" optional value={d.overallLevel ?? ""} onChange={(ev) => set({ overallLevel: (ev.currentTarget.value || null) as LanguageInput["overallLevel"] })}>
        <option value="">Non précisé</option>
        {OVERALL_LEVELS.map((l) => (
          <option key={l} value={l}>
            {overallLabel(l)}
          </option>
        ))}
      </SelectField>
    </div>
  );
}
